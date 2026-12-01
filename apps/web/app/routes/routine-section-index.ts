import type { RoutineSectionList } from "@ourdiu/shared";
import { data } from "react-router";
import { apiFetch, readJson } from "~/lib/api.server";
import { isRoutineDepartment } from "~/lib/routine";
import type { Route } from "./+types/routine-section-index";

/**
 * One department's sections, for a section page's search for another section,
 * which loads it when first used. A resource route, so section pages don't carry
 * the list; `null` when there's none (no live routine, or the API failed): the
 * search then opens what was typed.
 */
export async function loader({ request, params }: Route.LoaderArgs) {
  const { department } = params;
  if (!isRoutineDepartment(department)) {
    throw data("Not found", { status: 404 });
  }
  let list: RoutineSectionList | null = null;
  try {
    const res = await apiFetch(
      request,
      `/api/v1/routine/${department}/sections`,
    );
    if (res.ok) list = await readJson<RoutineSectionList>(res);
  } catch {
    // The search then opens what was typed.
  }
  return Response.json(
    { sections: list?.sections ?? null },
    { headers: { "cache-control": list ? "public, max-age=60" : "no-store" } },
  );
}
