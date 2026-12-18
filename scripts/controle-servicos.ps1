param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('Status', 'Stop')]
  [string]$Action,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$localState = Join-Path $projectRoot '.local-data'
. (Join-Path $PSScriptRoot 'servicos-cortex.ps1')
$services = @(
  @{ Name = 'ai'; Label = 'Painel de IA'; Port = 8000 },
  @{ Name = 'web'; Label = 'Site'; Port = 5173 },
  @{ Name = 'api'; Label = 'API'; Port = 3001 }
)
$expectedCommands = @{
  ai = Join-Path $projectRoot 'ai-agent\.venv\Scripts\adk.exe'
  web = Join-Path $projectRoot 'frontend\node_modules\vite\bin\vite.js'
  api = Join-Path $projectRoot 'backend\dist\main.js'
}

function Show-ServiceStatus {
  foreach ($service in $services) {
    $listener = Get-CortexPortListener $service.Port | Select-Object -First 1
    $record = Get-CortexServiceRecord $localState $service.Name
    if (!$listener) {
      Write-Output "$($service.Label): parado (porta $($service.Port) livre)"
    } elseif (Test-CortexManagedService $record $listener) {
      Write-Output "$($service.Label): Cortex ativo (porta $($service.Port), PID $($record.ProcessId))"
    } else {
      Write-Output "$($service.Label): porta $($service.Port) ocupada por processo nao registrado (PID $($listener.OwningProcess)); a acao parar pode encerra-lo"
    }
  }

  $database = Get-CortexPortListener 54329 | Select-Object -First 1
  if ($database) {
    Write-Output "PostgreSQL: ativo na porta 54329 (PID $($database.OwningProcess)); banco e dados preservados"
  } else {
    Write-Output 'PostgreSQL: parado na porta 54329'
  }
}

function Get-DescendantProcessIds {
  param([int]$ParentId, [object[]]$ProcessSnapshot)
  $children = @($ProcessSnapshot | Where-Object { [int]$_.ParentProcessId -eq $ParentId })
  foreach ($child in $children) {
    Get-DescendantProcessIds -ParentId ([int]$child.ProcessId) -ProcessSnapshot $ProcessSnapshot
    [int]$child.ProcessId
  }
}

if ($Action -eq 'Status') {
  Show-ServiceStatus
  exit 0
}

$targets = @()
foreach ($service in $services) {
  foreach ($listener in (Get-CortexPortListener $service.Port)) {
    $targets += [PSCustomObject]@{
      Service = $service
      ProcessId = [int]$listener.OwningProcess
    }
  }
}

if ($targets.Count) {
  Write-Output 'Serao encerradas as arvores de processos que ocupam as portas do Cortex:'
  foreach ($item in $targets) {
    Write-Output " - $($item.Service.Label), porta $($item.Service.Port), PID $($item.ProcessId)"
  }
} else {
  Write-Output 'Nenhum processo esta ouvindo nas portas 3001, 8000 ou 5173.'
}
Write-Output 'O PostgreSQL (54329) e o Ollama (11434) nao serao encerrados.'
if (!$Force) {
  $confirmation = Read-Host 'Operacoes em andamento podem ser interrompidas. Confirma? (S/N)'
  if ($confirmation -notin @('S', 's', 'SIM', 'sim')) {
    Write-Output 'Cancelado. Nenhum processo foi encerrado.'
    exit 0
  }
}

foreach ($processId in ($targets | Select-Object -ExpandProperty ProcessId -Unique)) {
  $processSnapshot = @(Get-CimInstance Win32_Process -ErrorAction Stop)
  $rootIds = @($processId)
  $target = $targets | Where-Object { $_.ProcessId -eq $processId } | Select-Object -First 1
  $process = $processSnapshot | Where-Object { [int]$_.ProcessId -eq $processId } | Select-Object -First 1
  $parentId = if ($process) { [int]$process.ParentProcessId } else { 0 }
  while ($parentId -gt 0) {
    $parent = $processSnapshot | Where-Object { [int]$_.ProcessId -eq $parentId } | Select-Object -First 1
    if (!$parent -or !$parent.CommandLine -or $parent.CommandLine.IndexOf([string]$expectedCommands[$target.Service.Name], [StringComparison]::OrdinalIgnoreCase) -lt 0) { break }
    $rootIds += $parentId
    $parentId = [int]$parent.ParentProcessId
  }
  $treeIds = @()
  foreach ($rootId in ($rootIds | Select-Object -Unique)) {
    $treeIds += @(Get-DescendantProcessIds -ParentId $rootId -ProcessSnapshot $processSnapshot)
    $treeIds += $rootId
  }
  foreach ($treeId in ($treeIds | Select-Object -Unique)) {
    if (Get-Process -Id $treeId -ErrorAction SilentlyContinue) {
      Stop-Process -Id $treeId -Force -ErrorAction Stop
    }
  }
}

foreach ($service in $services) {
  $deadline = (Get-Date).AddSeconds(15)
  do {
    $listeners = Get-CortexPortListener $service.Port
    if (!$listeners.Count) { break }
    Start-Sleep -Milliseconds 250
  } while ((Get-Date) -lt $deadline)
  if ((Get-CortexPortListener $service.Port).Count) {
    throw "$($service.Label): a porta $($service.Port) continua ocupada apos aguardar a parada."
  }
  $recordPath = Join-Path $localState "service-$($service.Name).json"
  if (Test-Path -LiteralPath $recordPath) { Remove-Item -LiteralPath $recordPath -Force }
  Write-Output "$($service.Label): porta $($service.Port) liberada."
}

Write-Output 'Portas 3001, 8000 e 5173 liberadas. PostgreSQL e Ollama preservados.'
