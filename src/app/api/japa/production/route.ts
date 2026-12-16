import { PHASE9_SPEC } from '@/lib/japa/server/phaseAuthority';
import { createPhaseRoutes } from '@/lib/japa/server/phaseRoute';

const routes = createPhaseRoutes(PHASE9_SPEC);

export const GET = routes.GET;
export const POST = routes.POST;
