import { PHASE8_SPEC } from '@/lib/japa/server/phaseAuthority';
import { createPhaseRoutes } from '@/lib/japa/server/phaseRoute';

const routes = createPhaseRoutes(PHASE8_SPEC);

export const GET = routes.GET;
export const POST = routes.POST;
