import { expect, test } from "bun:test";
const ci: any = Bun.YAML.parse(await Bun.file(`${import.meta.dir}/workflows/ci.yml`).text());
const evaluate = (expression: string, github: any) =>
  new Function("github", `return (${expression.replace(/^\$\{\{|\}\}$/g, "")});`)(github);
function event(
  number = 73,
  action = "synchronize",
  base = "main",
  run = 1,
  eventName = "pull_request",
) {
  return {
    workflow: "CI",
    run_id: run,
    event_name: eventName,
    ref: eventName === "push" ? "refs/heads/main" : `refs/pull/${number}/merge`,
    repository: "owner/repo",
    event: {
      action,
      changes: action === "edited" ? { base: { ref: { from: "feature-a" } } } : {},
      pull_request:
        eventName === "push"
          ? ({ number: undefined } as any)
          : { number, base: { ref: base }, head: { repo: { full_name: "owner/repo" } } },
    },
  };
}
const group = (github: any) =>
  ci.concurrency.group.replace(/\$\{\{(.*?)\}\}/g, (_: string, expr: string) =>
    evaluate(expr, github),
  );
const cancels = (old: any, next: any) =>
  group(old) === group(next) && evaluate(ci.concurrency["cancel-in-progress"], next);
test("successive commits and reruns supersede obsolete validation of the same PR", () => {
  expect(cancels(event(), event(73, "synchronize", "main", 2))).toBe(true);
  expect(cancels(event(), event(73, "synchronize", "feature-a", 3))).toBe(true);
});
test("other PRs and main pushes cannot cancel one another", () => {
  expect(cancels(event(), event(75))).toBe(false);
  expect(cancels(event(0, "push", "main", 1, "push"), event())).toBe(false);
  expect(cancels(event(), event(0, "push", "main", 2, "push"))).toBe(false);
  expect(group(event(0, "push", "main", 1, "push"))).not.toBe(
    group(event(0, "push", "main", 2, "push")),
  );
});
test("stacks and base edits receive integrated CI with compatible names", () => {
  expect(ci.on.pull_request.branches).toBeUndefined();
  expect(ci.on.pull_request.types).toContain("edited");
  expect(ci.on.push.branches).toEqual(["main"]);
  expect(["lint-and-format", "mobile", "web", "backend"].map((id) => ci.jobs[id].name)).toEqual([
    "Lint y formato",
    "Validación Mobile",
    "Validación Web",
    "Verificación Backend",
  ]);
  for (const id of ["lint-and-format", "mobile", "web", "backend"]) {
    expect(ci.jobs[id].if).toBeUndefined();
    expect(ci.jobs[id].steps[0].with?.ref).toBeUndefined();
  }
});
test("Production runs only on a main push and metadata edits keep validation", () => {
  for (const action of ["opened", "synchronize", "reopened", "ready_for_review", "edited"]) {
    expect(evaluate(ci.jobs.production.if, event(73, action))).toBe(false);
  }
  expect(evaluate(ci.jobs.production.if, event(0, "push", "main", 1, "push"))).toBe(true);
  const metadata = event(73, "edited");
  metadata.event.changes = {} as any;
  expect(cancels(event(), metadata)).toBe(false);
});
test("an old main rerun cannot promote Production over the current commit", async () => {
  const steps = ci.jobs.production.steps;
  const step = steps.find((s: any) => s.id === "production-target");
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const messages: string[] = [];
  const core = {
    summary: {
      addRaw: (s: string) => {
        messages.push(s);
        return { write: async () => {} };
      },
    },
  };
  const github = {
    rest: { git: { getRef: async () => ({ data: { object: { sha: "current" } } }) } },
  };
  expect(
    await new AsyncFunction("github", "context", "core", step.with.script)(
      github,
      { repo: { owner: "owner", repo: "repo" }, sha: "obsolete" },
      core,
    ),
  ).toBe(false);
  expect(messages).toHaveLength(1);
  expect(
    await new AsyncFunction("github", "context", "core", step.with.script)(
      github,
      { repo: { owner: "owner", repo: "repo" }, sha: "current" },
      core,
    ),
  ).toBe(true);
  for (const deploy of steps.slice(steps.indexOf(step) + 1)) {
    expect(deploy.if).toBe("steps.production-target.outputs.result == 'true'");
  }
  expect(ci.jobs.production.concurrency["cancel-in-progress"]).toBe(false);
});
