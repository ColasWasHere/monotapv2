import worker from '../../../../worker/index';

// Keep the Pages and existing Workers URLs on the same authenticated API.
export const onRequest: PagesFunction<Env & { AUTH_SECRET: string }> = (context) => {
  return worker.fetch(context.request, context.env, {
    waitUntil: context.waitUntil.bind(context),
    passThroughOnException: context.passThroughOnException.bind(context),
    props: {},
  } as ExecutionContext);
};
