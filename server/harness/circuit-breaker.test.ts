import { describe, it, expect } from "vitest";
import { CircuitBreaker } from "./circuit-breaker.ts";

const agentId = "bot-1";

function sample(cumulative: number, ts: number) {
  return { cumulative, ts };
}

describe("CircuitBreaker", () => {
  it("stays healthy while signals are normal", () => {
    const cb = new CircuitBreaker();
    const d = cb.beat({ agentId, sample: sample(100, 1000), progressing: true, repeatCalls: 0 });
    expect(d.state.level).toBe("healthy");
    expect(d.action).toBe("none");
    expect(d.changed).toBe(false);
  });

  it("escalates to steering on repeated identical tool calls", () => {
    const cb = new CircuitBreaker({ repeatThreshold: 3, hardStop: false });
    let last: ReturnType<typeof cb.beat> | null = null;
    // Beats at repeat counts 1, 2, 3 → the last is the first escalation.
    for (let i = 0; i < 3; i++) {
      last = cb.beat({ agentId, sample: sample(100, i * 100), progressing: true, repeatCalls: i + 1 });
    }
    expect(last!.state.level).toBe("steering");
    expect(last!.state.cause).toBe("repeat_loop");
    expect(last!.action).toBe("steer");
  });

  it("escalates one level per beat — never jumps to stop", () => {
    const cb = new CircuitBreaker({ repeatThreshold: 1, hardStop: true });
    // beat 1: healthy -> steering
    const d1 = cb.beat({ agentId, sample: sample(1, 100), progressing: false, repeatCalls: 5 });
    expect(d1.state.level).toBe("steering");
    // beat 2: steering -> constrained
    const d2 = cb.beat({ agentId, sample: sample(2, 200), progressing: false, repeatCalls: 5 });
    expect(d2.state.level).toBe("constrained");
    // beat 3: constrained -> stopped (hardStop on)
    const d3 = cb.beat({ agentId, sample: sample(3, 300), progressing: false, repeatCalls: 5 });
    expect(d3.state.level).toBe("stopped");
    expect(d3.action).toBe("stop");
  });

  it("caps at constrained when hardStop is off", () => {
    const cb = new CircuitBreaker({ repeatThreshold: 1, hardStop: false });
    for (let i = 0; i < 5; i++) {
      cb.beat({ agentId, sample: sample(i, i * 100), progressing: false, repeatCalls: 5 });
    }
    expect(cb.level(agentId)).toBe("constrained");
  });

  it("de-escalates on healthy beats after a trip", () => {
    const cb = new CircuitBreaker({ repeatThreshold: 1 });
    cb.beat({ agentId, sample: sample(1, 100), progressing: false, repeatCalls: 5 }); // steering
    expect(cb.level(agentId)).toBe("steering");
    cb.beat({ agentId, sample: sample(2, 200), progressing: true, repeatCalls: 0 }); // healthy -> de-escalate
    expect(cb.level(agentId)).toBe("healthy");
  });

  it("trips on spend ceiling", () => {
    const cb = new CircuitBreaker({ spendCeiling: 1000 });
    const d = cb.beat({ agentId, sample: sample(5000, 500), progressing: true, repeatCalls: 0 });
    expect(d.state.cause).toBe("spend");
    expect(["steering", "constrained", "stopped"]).toContain(d.state.level);
  });

  it("trips on velocity ceiling", () => {
    const cb = new CircuitBreaker({ velocityCeiling: 100 });
    // baseline, then dt=1s, delta=1000 tokens -> velocity 1000/s > 100
    cb.beat({ agentId, sample: sample(0, 1000), progressing: true, repeatCalls: 0 });
    const d = cb.beat({
      agentId,
      sample: sample(1000, 2000),
      progressing: true,
      repeatCalls: 0,
    });
    expect(d.state.cause).toBe("spend");
  });
});
