import { PHASE2_SPEC } from '@/lib/japa/server/phaseAuthority';
import { createPhaseRoutes } from '@/lib/japa/server/phaseRoute';

const routes = createPhaseRoutes(PHASE2_SPEC);

export const GET = routes.GET;
export const POST = routes.POST;
