export const officeAgents = [
  { id: 'coordinator', idle: '/office/agents/coordinator-idle.webp', pixel: '/office/agents/coordinator-pixel.png', sprite: '/office/agents/coordinator-sprite.png', active: '/office/agents/coordinator-active.mp4' },
  { id: 'ingest', idle: '/office/agents/ingest-idle.webp', pixel: '/office/agents/ingest-pixel.png', sprite: '/office/agents/ingest-sprite.png', active: '/office/agents/ingest-active.mp4' },
  { id: 'security', idle: '/office/agents/security-idle.webp', pixel: '/office/agents/security-pixel.png', sprite: '/office/agents/security-sprite.png', active: '/office/agents/security-active.mp4' },
  { id: 'supervisor', idle: '/office/agents/supervisor-idle.webp', pixel: '/office/agents/supervisor-pixel.png', sprite: '/office/agents/supervisor-sprite.png', active: '/office/agents/supervisor-active.mp4' },
  { id: 'customer', idle: '/office/agents/customer-idle.webp', pixel: '/office/agents/customer-pixel.png', sprite: '/office/agents/customer-sprite.png', active: '/office/agents/customer-active.mp4' },
  { id: 'professor', idle: '/office/agents/professor-idle.webp', pixel: '/office/agents/professor-pixel.png', sprite: '/office/agents/professor-sprite.png', active: '/office/agents/professor-active.mp4' },
  { id: 'personas', idle: '/office/agents/personas-idle.webp', pixel: '/office/agents/personas-pixel.png', sprite: '/office/agents/personas-sprite.png', active: '/office/agents/personas-active.mp4' },
  { id: 'bugger', idle: '/office/agents/bugger-idle.webp', pixel: '/office/agents/bugger-pixel.png', sprite: '/office/agents/bugger-sprite.png', active: '/office/agents/bugger-active.mp4' },
] as const;

export type OfficeAgentId = typeof officeAgents[number]['id'];
export type OfficeWing = 'ala1' | 'ala2';
export type AvailableOfficeAssets = {
  agents: Partial<Record<OfficeAgentId, { idle?: string; pixel?: string; sprite?: string; active?: string }>>;
  rooms: Partial<Record<OfficeWing, string>>;
};

const officeRoomPaths: Record<OfficeWing, string> = {
  ala1: '/office/rooms/ala1-bg.webp',
  ala2: '/office/rooms/ala2-bg.webp',
};

async function findOptionalAsset(path: string): Promise<string | undefined> {
  const response = await fetch(path, { method: 'HEAD' });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Falha ao verificar asset opcional (${response.status}).`);
  const expectedType = path.endsWith('.webp')
    ? 'image/webp'
    : path.endsWith('.png')
      ? 'image/png'
      : 'video/mp4';
  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== expectedType) return undefined;
  return path;
}

export async function discoverOfficeAssets(): Promise<AvailableOfficeAssets> {
  const agentAssets = await Promise.all(officeAgents.map(async agent => ({
    id: agent.id,
    idle: await findOptionalAsset(agent.idle),
    pixel: await findOptionalAsset(agent.pixel),
    sprite: await findOptionalAsset(agent.sprite),
    active: await findOptionalAsset(agent.active),
  })));
  const roomAssets = await Promise.all(
    (Object.entries(officeRoomPaths) as [OfficeWing, string][]).map(async ([wing, path]) => ({
      wing,
      path: await findOptionalAsset(path),
    })),
  );
  const agents: AvailableOfficeAssets['agents'] = {};
  const rooms: AvailableOfficeAssets['rooms'] = {};

  for (const asset of agentAssets) {
    if (asset.idle || asset.pixel || asset.sprite || asset.active) {
      agents[asset.id] = {
        idle: asset.idle,
        pixel: asset.pixel,
        sprite: asset.sprite,
        active: asset.active,
      };
    }
  }
  for (const asset of roomAssets) {
    if (asset.path) rooms[asset.wing] = asset.path;
  }

  return { agents, rooms };
}
