import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ProfessionalReviewPort } from "@/application/professional-review-port";
import { createDemoProfessionalReviewAdapter } from "@/infrastructure/demo-professional-review-adapter";
import { useProfessionalReview } from "@/presentation/hooks/use-professional-review";

test("no duplica acciones sobre una solicitud ni aplica una respuesta de otro adaptador", async () => {
  const adapter = createDemoProfessionalReviewAdapter();
  const rows = await adapter.readProfessionalRequests();
  const receipt = await adapter.performProfessionalRequestAction(rows[0].id, "startReview");
  let finish!: (result: typeof receipt) => void;
  const pending = new Promise<typeof receipt>((resolve) => {
    finish = resolve;
  });
  const port: ProfessionalReviewPort = {
    readProfessionalRequests: async () => rows,
    performProfessionalRequestAction: jest.fn(() => pending),
  };
  const { result, rerender } = renderHook(
    ({ source }: { source: ProfessionalReviewPort }) => useProfessionalReview(source),
    { initialProps: { source: port } },
  );
  await waitFor(() => expect(result.current.status).toBe("success"));
  let submission!: Promise<void>;
  act(() => {
    submission = result.current.performAction(rows[0].id, "startReview");
    void result.current.performAction(rows[0].id, "startReview");
  });
  expect(port.performProfessionalRequestAction).toHaveBeenCalledTimes(1);
  rerender({ source: { ...port, readProfessionalRequests: async () => rows } });
  await waitFor(() => expect(result.current.status).toBe("success"));
  act(() => {
    void result.current.performAction(rows[0].id, "startReview");
  });
  expect(port.performProfessionalRequestAction).toHaveBeenCalledTimes(1);
  await act(async () => {
    finish(receipt);
    await submission;
  });
  expect(result.current.requests[0].status).toBe("received");
  expect(result.current.getRequestFeedback(rows[0].id).status).toBe("idle");
});
