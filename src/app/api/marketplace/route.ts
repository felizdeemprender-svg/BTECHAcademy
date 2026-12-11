import { NextResponse } from 'next/server';
import { resolveGateway } from '@/lib/api/gateway';
import { handleGetMarketplaceCatalog } from '@/lib/api/catalog-handlers';
import { getOrLoadServerCache } from '@/lib/cache/server-ttl-cache';

export const dynamic = 'force-dynamic';

const MARKETPLACE_CACHE_KEY = 'api:marketplace:v1';
const MARKETPLACE_TTL_MS = 60_000;

interface CachedMarketplaceBody {
  status: number;
  body: Record<string, unknown>;
}

// Ruta publica critica (sin auth). Cache in-memory de 60s con stampede guard alineado a s-maxage=60.
export async function GET() {
  const { value, hit } = await getOrLoadServerCache<CachedMarketplaceBody>(
    MARKETPLACE_CACHE_KEY,
    MARKETPLACE_TTL_MS,
    async () => {
      const res = await handleGetMarketplaceCatalog(await resolveGateway());
      const body = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        throw new Error(String(body?.error || 'Error al cargar el catalogo'));
      }
      return { status: res.status, body };
    },
  ).catch((err) => ({
    value: {
      status: 500,
      body: { error: err instanceof Error ? err.message : 'Error al cargar el catalogo' },
    },
    hit: false,
  }));

  return NextResponse.json(value.body, {
    status: value.status,
    headers: {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      'X-Cache': hit ? 'HIT' : 'MISS',
    },
  });
}
