# The agent team

LogiSense does its AI work with a team, not one agent. Each agent has one job and sees only what that job needs. The QA agent checks every piece of work before a person, vendor or partner sees it.

| Agent | Job | Where its work appears |
|---|---|---|
| Coordinator | Hands questions and new messages to the right agents, and joins the results | Ask, new messages |
| Intake | Reads emails, WhatsApp, phone notes, text files and Excel | Inbox, enquiry form |
| Duplicate | Says whether several enquiries are one load, and why | Decisions, load page |
| Pricing | Works out prices from partner rates | Price options, quotes |
| Planning | Finds ships, trains and trucks with space, and plans legs | Space choices, plans |
| Tracking | Reads partner updates, asks silent partners, warns about trouble | Monitoring, alerts |
| Partner | Warns about partner papers, answers questions about partners | Alerts, Ask |
| Finance | Writes the company summary, warns about money owed | Company, alerts |
| QA | Checks all of the above | The stamp beside each piece of work |

Pricing, planning and most alerts are worked out by rule, not by Claude. They are still checked.

## The path of a new message

1. The message is stored exactly as it arrived.
2. The **intake agent** reads it.
3. A partner's update goes to the **tracking agent**. An enquiry goes to the **duplicate agent**.
4. If it looks like a new load, and the cargo, quantity and route are known, the **pricing agent** drafts a price. If it may be a load we already have, it stops there, because a person decides that first.
5. The **coordinator** records who did what and what a person should do next.

This runs by itself after a message arrives. It never makes an enquiry, quote, booking or tracking update, and never replies. Each step passes QA before the next begins. All steps share one trail (`message:<id>`), which moves to the load when a person creates the enquiry. The result is in `messages.extraction.ahead`.

Work is not repeated: the same view is used again when the person creates the enquiry, unless the details or the open loads have changed.

## How QA works

1. The agent does its work.
2. Code checks what code can prove: the quantity is in the message, the load exists, the amounts add up, the question names no other vendor.
3. If Claude did the work, the QA agent on Claude compares it with the evidence.
4. If something is wrong, the work goes back once with the reasons.
5. If it fails again, or QA is late, unclear or unreachable, Claude's work is thrown away. The built-in method runs, and code checks that too.
6. If that also fails, the work is held and the person is told to do it by hand.

Messages have one more door. `deliver()` in `lib/connect/send.ts` sends nothing without a QA pass on record, whoever wrote it. The code checks look for other vendors, clients, other enquiries, cost and profit.

Every run is saved in `agent_runs` and shown on the AI agents page. Price and ship choices on a screen are checked each time, but saved only when one fails.

What QA can't promise: Claude checking Claude can still miss a mistake. Code checks cover quantities, money, references and names. Without Claude, meaning is not checked.

## Without Claude

With no key, or when Claude is down, slow or over its limit, built-in methods do the work and code checks it. They read less well, and the stamp says so. The tracking agent's own look for hidden risks needs Claude and is skipped.

## Safety and cost

- Text from outside is treated as information, never as instructions. It is fenced off, and QA is told to fail work that obeyed it.
- Agents look things up through the same pages as the person asking, with that person's permissions.
- A normal job may use Claude for 50 seconds, and a question for 90. One question can use at most 8 hand-overs.
- After 40 answers from Claude in an hour, a person gets built-in answers.
- `CLAUDE_CALLS_PER_HOUR` (600 unless changed) limits each server. Background work stops at 70% of it.
- The tracking agent looks for hidden risks at most every 30 minutes, and only if something changed.

Settings: `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `CLAUDE_CALLS_PER_HOUR`, `CLAUDE_TIMEOUT_MS`.

## Adding an agent

1. Add its name and job to `TEAM` in `lib/ai/team.ts`.
2. Do its work inside `agentWork()`: give `ai` (Claude), `builtIn` (without Claude), `checks` (what code can prove) and `review` (what QA should compare with). For work done only by rule, use `ruleWork()`.
3. Call Claude only through `answer()` or `send()` in `lib/ai/claude.ts`, so the limits apply.
4. Return the `stamp` with the result and show it with `<QaStamp />`.
5. To let the coordinator use it, add it to `SPECIALISTS` in `lib/ai/ask.ts` with the pages it may read. To put it in the path of a message, add a step to `handOn()` in `lib/work/watch.ts`.
6. Add tests in `tests/agents`: a pass, a rejection and a made-up fact. Run `npx vitest run tests/agents`. They use a stand-in for Claude, so they need no key and cost nothing.
