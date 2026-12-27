/* The one route shape a page receives. The shell needs the id; a template that
   renders a collection needs its params. Everything else is route metadata. */
export type PageRoute = {
  id: string;
  kind: string;
  path: string;
  params?: Record<string, string>;
  /* Redirect routes only: the target the generator derived. */
  redirect?: string;
};
