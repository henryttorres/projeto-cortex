import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');
const REFERENCIAS_DIR = path.join(DOCS_DIR, 'Referencias');
const EVIDENCIAS_DIR = path.join(DOCS_DIR, 'evidencias');
const ESCOLAS_DIR = path.join(DOCS_DIR, 'Escolas');
const MOC_PATH = path.join(DOCS_DIR, '00-Cortex-Brain-MOC.md');

const MIRROR_SOURCES = [
  { src: 'README.md', dest: 'README-Raiz.md', title: 'README Principal do Repositório', tag: 'cortex/referencia' },
  { src: 'COMECE-AQUI.md', dest: 'COMECE-AQUI.md', title: 'Comece Aqui (Setup & Fluxo Local)', tag: 'cortex/referencia' },
  { src: 'ai-agent/README.md', dest: 'README-AI-Agent.md', title: 'Guia do Agente Python ADK', tag: 'cortex/referencia' },
  { src: 'backend/README.md', dest: 'README-Backend.md', title: 'Guia do Backend NestJS & Prisma', tag: 'cortex/referencia' },
  { src: 'frontend/README.md', dest: 'README-Frontend.md', title: 'Guia do Frontend React & PWA', tag: 'cortex/referencia' },
  { src: '.github/copilot-instructions.md', dest: 'Copilot-Instructions.md', title: 'Instruções Oficiais do Repositório', tag: 'cortex/referencia' },
  { src: 'GEMINI.md', dest: 'GEMINI-Memory.md', title: 'Memória Persistente do Workspace (Antigravity)', tag: 'cortex/memoria', optional: true },
  { src: 'referencias/fragmentos/cortex-gap-map.md', dest: 'Mapa-de-Gap-Cortex.md', title: 'Mapa de Gap Cortéx (Referência Histórica)', tag: 'cortex/referencia', optional: true },
];

function wrapHexColorsInBackticks(text) {
  if (!text) return text;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let inCodeBlock = false;
  return lines
    .map((line) => {
      if (line.trimStart().startsWith('```')) {
        inCodeBlock = !inCodeBlock;
        return line;
      }
      if (inCodeBlock) return line;
      return line
        .split(/(`[^`]*`)/g)
        .map((segment, index) => {
          if (index % 2 === 1) return segment;
          return segment.replace(/(^|[\s(|/:-])#([0-9A-Fa-f]{8}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/g, '$1`#$2`');
        })
        .join('');
    })
    .join('\n');
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function stripLeadingFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return normalized;
  const endIdx = normalized.indexOf('\n---\n', 4);
  if (endIdx === -1) return normalized;
  return normalized.slice(endIdx + 5).replace(/^\n+/, '');
}

function extractSkillMeta(raw, fallbackName) {
  const normalized = raw.replace(/\r\n/g, '\n');
  let name = fallbackName;
  let description = '';
  if (normalized.startsWith('---\n')) {
    const endIdx = normalized.indexOf('\n---\n', 4);
    if (endIdx !== -1) {
      const fm = normalized.slice(4, endIdx);
      const nameMatch = fm.match(/^name:\s*(.+)$/m);
      const descMatch = fm.match(/^description:\s*(.+)$/m);
      if (nameMatch) name = nameMatch[1].trim().replace(/^["']|["']$/g, '');
      if (descMatch) description = descMatch[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  return { name, description };
}

function walkMarkdownFiles(dirPath, results = []) {
  if (!fs.existsSync(dirPath)) return results;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === '.obsidian' || entry.name === 'Templates' || entry.name.startsWith('Sem título')) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(full, results);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      results.push(full);
    }
  }
  return results;
}

function toVaultLink(absPath) {
  const rel = path.relative(DOCS_DIR, absPath).replace(/\\/g, '/');
  return rel.replace(/\.md$/i, '');
}

function syncMirroredDocs() {
  ensureDir(REFERENCIAS_DIR);
  const synced = [];

  for (const item of MIRROR_SOURCES) {
    const srcAbs = path.join(ROOT_DIR, item.src);
    if (!fs.existsSync(srcAbs)) {
      if (!item.optional) {
        console.warn(`[sync-obsidian-vault] Aviso: origem ausente (${item.src})`);
      }
      continue;
    }
    const raw = fs.readFileSync(srcAbs, 'utf8');
    const body = wrapHexColorsInBackticks(stripLeadingFrontmatter(raw).trimEnd());
    const outAbs = path.join(REFERENCIAS_DIR, item.dest);
    const content = [
      '---',
      'data: "2026-12-05"',
      'projeto: "Projeto Cortéx"',
      'status: "dev"',
      `fonte_original: "${item.src}"`,
      'tags:',
      `  - ${item.tag}`,
      '  - status/dev',
      '---',
      '',
      `# ${item.title}`,
      '',
      `Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]`,
      `Tags: #${item.tag} #status/dev`,
      '',
      '> [!info] Espelho Sincronizado Automaticamente',
      `> Fonte canônica fora de \`docs/\`: \`${item.src}\`. Atualize este espelho com \`node scripts/sync-obsidian-vault.mjs\`.`,
      '',
      '---',
      '',
      body,
      '',
    ].join('\n');
    fs.writeFileSync(outAbs, content, 'utf8');
    synced.push({ title: item.title, link: toVaultLink(outAbs), src: item.src });
  }

  return synced;
}

function syncSkillsNote() {
  const skillsRoot = path.join(ROOT_DIR, '.agent', 'skills');
  const rows = [];
  if (fs.existsSync(skillsRoot)) {
    const dirs = fs.readdirSync(skillsRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
    for (const dir of dirs) {
      const skillFile = path.join(skillsRoot, dir.name, 'SKILL.md');
      if (!fs.existsSync(skillFile)) continue;
      const meta = extractSkillMeta(fs.readFileSync(skillFile, 'utf8'), dir.name);
      const safeDescription = wrapHexColorsInBackticks(meta.description || 'Skill oficial do Projeto Cortéx.');
      rows.push(`- **\`${meta.name}\`** (\`.agent/skills/${dir.name}/SKILL.md\`): ${safeDescription}`);
    }
  }

  const outAbs = path.join(REFERENCIAS_DIR, 'Skills-Cortex.md');
  const content = [
    '---',
    'data: "2026-12-05"',
    'projeto: "Projeto Cortéx"',
    'status: "dev"',
    'tags:',
    '  - cortex/referencia',
    '  - cortex/skills',
    '  - status/dev',
    '---',
    '',
    '# Skills Oficiais do Projeto Cortéx',
    '',
    'Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]',
    'Tags: #cortex/referencia #cortex/skills #status/dev',
    '',
    '> [!tip] Catálogo de Playbooks (.agent/skills/)',
    '> Lista gerada automaticamente por `node scripts/sync-obsidian-vault.mjs`.',
    '',
    ...(rows.length > 0 ? rows : ['- Nenhuma skill encontrada em `.agent/skills/`.']),
    '',
  ].join('\n');
  fs.writeFileSync(outAbs, content, 'utf8');
  return { title: 'Skills Oficiais do Projeto Cortéx', link: toVaultLink(outAbs), count: rows.length };
}

function extractNoteTitle(filePath) {
  const body = stripLeadingFrontmatter(fs.readFileSync(filePath, 'utf8'));
  const h1 = body.match(/^#\s+(.+)$/m);
  return h1 ? h1[1].trim() : path.basename(filePath, '.md');
}

function syncReferenciasMoc(syncedDocs, skillsInfo) {
  const outAbs = path.join(REFERENCIAS_DIR, '00-Referencias-MOC.md');
  const mirroredDests = new Set(MIRROR_SOURCES.map((item) => item.dest.toLowerCase()));
  const extraFiles = walkMarkdownFiles(REFERENCIAS_DIR)
    .filter((f) => {
      const base = path.basename(f).toLowerCase();
      return base !== '00-referencias-moc.md' && base !== 'skills-cortex.md' && !mirroredDests.has(base);
    })
    .sort((a, b) => a.localeCompare(b));
  const extraNotes = extraFiles.map((f) => ({
    title: extractNoteTitle(f),
    link: toVaultLink(f),
  }));

  const lines = [
    '---',
    'data: "2026-12-05"',
    'projeto: "Projeto Cortéx"',
    'status: "dev"',
    'tags:',
    '  - cortex/referencia',
    '  - cortex/mapa',
    '  - status/dev',
    '---',
    '',
    '# 00 · Referências Técnicas & Docs do Repositório',
    '',
    'Project: [[00-Cortex-Brain-MOC]] | Canvas: [[Mapa-Arquitetura-Cortex.canvas]]',
    'Tags: #cortex/referencia #cortex/mapa #status/dev',
    '',
    '> [!info] Espelhos sincronizados de fora de `docs/`',
    '> Este hub conecta READMEs, instruções do repositório, skills, estudos do NotebookLM e mapas de referência ao Grafo do Obsidian.',
    '',
    '## Documentos de Referência (Espelhos do Repositório)',
    ...syncedDocs.map((d) => `- [[${d.link}]] — ${d.title} (\`${d.src}\`)`),
    `- [[${skillsInfo.link}]] — ${skillsInfo.title} (${skillsInfo.count} skills)`,
    '',
    '## Base de Conhecimento & Estudos (NotebookLM)',
    ...(extraNotes.length > 0 ? extraNotes.map((n) => `- [[${n.link}]] — ${n.title}`) : ['- Nenhuma nota adicional em `docs/Referencias/`.']),
    '',
  ];
  fs.writeFileSync(outAbs, lines.join('\n'), 'utf8');
  return { mocLink: toVaultLink(outAbs), extraNotes };
}

function syncEvidenciasMoc() {
  ensureDir(EVIDENCIAS_DIR);
  const mdFiles = walkMarkdownFiles(EVIDENCIAS_DIR)
    .filter((f) => path.basename(f).toLowerCase() !== '00-evidencias-moc.md')
    .sort((a, b) => a.localeCompare(b));

  const subDirs = fs
    .readdirSync(EVIDENCIAS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));

  const outAbs = path.join(EVIDENCIAS_DIR, '00-Evidencias-MOC.md');
  const lines = [
    '---',
    'data: "2026-12-05"',
    'projeto: "Projeto Cortéx"',
    'status: "dev"',
    'tags:',
    '  - evidencias/indice',
    '  - cortex/validacao',
    '  - status/dev',
    '---',
    '',
    '# 00 · Hub de Evidências, Pilotos & Progresso Cortéx',
    '',
    'Project: [[00-Cortex-Brain-MOC]] | Canvas: [[Mapa-Arquitetura-Cortex.canvas]] | Related: [[OFFICE_PROGRESS]] | [[VALIDATION_WAVE_REPORT]]',
    'Tags: #evidencias/indice #cortex/validacao #status/dev',
    '',
    '> [!tip] Fluxo para Novas Evidências no Obsidian',
    '> Crie notas nesta pasta usando `[[Templates/Basico-Cortex]]` e rode `node scripts/sync-obsidian-vault.mjs` para conectar automaticamente ao grafo central.',
    '',
    '## Notas em `docs/evidencias/`',
    ...(mdFiles.length > 0 ? mdFiles.map((f) => `- [[${toVaultLink(f)}]]`) : ['- Nenhuma nota `.md` registrada ainda.']),
    '',
    '## Relatórios & Validações Históricas',
    '- [[VALIDATION_WAVE_REPORT]]',
    '- [[validacao-2026-09-28]]',
    '- [[validacao-2026-09-29]]',
    '- [[validacao-2026-10-02]]',
    '',
    '## Pastas de Capturas (`docs/evidencias/`)',
    ...(subDirs.length > 0 ? subDirs.map((d) => `- \`docs/evidencias/${d}/\``) : ['- Nenhuma subpasta de capturas.']),
    '',
  ];
  fs.writeFileSync(outAbs, lines.join('\n'), 'utf8');
  return { mocLink: toVaultLink(outAbs), notes: mdFiles.map(toVaultLink) };
}

function updateBrainMoc(evidenciasInfo, referenciasInfo, syncedDocs, skillsInfo) {
  if (!fs.existsSync(MOC_PATH)) {
    throw new Error(`MOC principal não encontrado: ${MOC_PATH}`);
  }
  const existing = fs.readFileSync(MOC_PATH, 'utf8').replace(/\r\n/g, '\n');
  const existingWithoutAuto = existing.replace(/<!-- AUTO-SYNC:START -->[\s\S]*?<!-- AUTO-SYNC:END -->/, '');
  const allDocs = walkMarkdownFiles(DOCS_DIR).map(toVaultLink).sort((a, b) => a.localeCompare(b));
  const unlinkedDocs = allDocs.filter((link) => {
    if (link === '00-Cortex-Brain-MOC') return false;
    if (link.startsWith('evidencias/') || link.startsWith('Referencias/') || link.startsWith('Escolas/')) return false;
    return !existingWithoutAuto.includes(`[[${link}]]`) && !existingWithoutAuto.includes(`[[${link}|`);
  });

  const escolasNotes = walkMarkdownFiles(ESCOLAS_DIR).map(toVaultLink).sort((a, b) => a.localeCompare(b));

  const autoBlock = [
    '<!-- AUTO-SYNC:START -->',
    `- **Hub de Evidências:** [[${evidenciasInfo.mocLink}]]`,
    ...evidenciasInfo.notes.map((link) => `  - [[${link}]]`),
    `- **Hub de Referências Técnicas:** [[${referenciasInfo.mocLink}]]`,
    ...syncedDocs.map((d) => `  - [[${d.link}]]`),
    `  - [[${skillsInfo.link}]]`,
    ...referenciasInfo.extraNotes.map((n) => `  - [[${n.link}]]`),
    ...(escolasNotes.length > 0 ? ['- **Escolas Parceiras (`docs/Escolas/`):**', ...escolasNotes.map((l) => `  - [[${l}]]`)] : []),
    ...(unlinkedDocs.length > 0 ? ['- **Outras Notas Indexadas Automaticamente:**', ...unlinkedDocs.map((l) => `  - [[${l}]]`)] : []),
    '<!-- AUTO-SYNC:END -->',
  ].join('\n');

  const startMarker = '<!-- AUTO-SYNC:START -->';
  const endMarker = '<!-- AUTO-SYNC:END -->';
  let updated;
  if (existing.includes(startMarker) && existing.includes(endMarker)) {
    updated = existing.replace(/<!-- AUTO-SYNC:START -->[\s\S]*?<!-- AUTO-SYNC:END -->/, autoBlock);
  } else {
    updated = `${existing.trimEnd()}\n\n## 6. Evidências & Referências Sincronizadas (Auto-Index)\n\n${autoBlock}\n`;
  }
  fs.writeFileSync(MOC_PATH, updated, 'utf8');
  return { totalDocsInVault: allDocs.length, autoLinkedNew: unlinkedDocs.length };
}

function main() {
  const syncedDocs = syncMirroredDocs();
  const skillsInfo = syncSkillsNote();
  const referenciasInfo = syncReferenciasMoc(syncedDocs, skillsInfo);
  const evidenciasInfo = syncEvidenciasMoc();
  const mocSummary = updateBrainMoc(evidenciasInfo, referenciasInfo, syncedDocs, skillsInfo);

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        mirroredDocs: syncedDocs.length,
        skillsIndexed: skillsInfo.count,
        evidenciasNotes: evidenciasInfo.notes.length,
        totalMarkdownInVault: mocSummary.totalDocsInVault,
        extraUnlinkedAdded: mocSummary.autoLinkedNew,
      },
      null,
      2,
    ),
  );
}

main();
