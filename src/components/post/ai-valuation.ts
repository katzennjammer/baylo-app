import { useEffect, useRef } from "react";

import { ApiError } from "../../api/client";
import { fetchAiValuation, type Category } from "../../api/post";
import { aiKeyOf, usePost } from "../../post/state";

/**
 * The value step's online price check: asks /api/ai/valuation once per
 * (title, category, condition). The step (RdStepValue) shows what came back.
 *
 * ── WHAT IS SENT ────────────────────────────────────────────────────────────
 *
 * The title, category and condition. Never the photo.
 *
 * ── ASKED ONCE ──────────────────────────────────────────────────────────────
 *
 * The answer lives in wizard state (`aiValuation`), not here, so leaving the
 * step and coming back does not ask again — each ask is a billed web search
 * and the route allows ten an hour. Changing the title, category or condition
 * clears it (see `reduce`), and the next visit asks about the new item.
 *
 * ── SOURCES ARE SHOWN, NOT KEPT ─────────────────────────────────────────────
 *
 * The links are for the person deciding on a value now. The listing stores
 * only the number and that it came from AI.
 */

export function useAiValuation() {
  const { state, dispatch } = usePost();
  const key = aiKeyOf(state);
  const asked = useRef<string | null>(null);
  const ready =
    !!state.category &&
    !!state.valuation &&
    !state.revaluationSpent &&
    state.title.trim().length > 0 &&
    state.aiValuation === null;

  // `asked` only guards the gap between dispatching "ai/pending" and the
  // re-render that makes `ready` false (React runs effects twice in dev). Once
  // there is any answer it is released, so "Try again" — which clears the
  // answer — asks again.
  useEffect(() => {
    if (state.aiValuation !== null) asked.current = null;
  }, [state.aiValuation]);

  useEffect(() => {
    if (!ready || asked.current === key || !state.category) return;
    asked.current = key;
    dispatch({ type: "ai/pending", key });
    fetchAiValuation({
      title: state.title.trim(),
      category: state.category as Category,
      condition: state.condition,
    })
      .then((result) => dispatch({ type: "ai/done", key, result }))
      .catch((cause) => {
        dispatch({
          type: "ai/failed",
          key,
          message:
            cause instanceof ApiError && cause.status === 429
              ? "You have used the AI estimates available for now."
              : cause instanceof ApiError && cause.status !== 0 && cause.message
                ? cause.message
                : "AI valuation is unavailable right now.",
        });
      });
  }, [ready, key, state.title, state.category, state.condition, dispatch]);
}
