'use strict';
// The coaching rules that work without any AI. Each finding names the system part that is weak.
const PART = { goal: 'Goal', loop: 'Feedback loop', bottleneck: 'Bottleneck', memory: 'Memory', focus: 'Focus' };
const k = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);

function coach(rows, day) {
  // The same advice for several projects becomes one tip that names them all.
  const out = [], add = (r, part, weight, title, why, fix) => {
    let t = out.find(x => x.title === title);
    if (!t) out.push(t = { part: PART[part], weight, title, why, fix, ids: [], projects: [] });
    if (r) { t.ids.push(r.id); t.projects.push(r.name); } t.weight = Math.max(t.weight, weight);
  };
  for (const r of rows) {
    const worked = r.minutes >= 10, m = r.md;
    if (!m.fileCount) { add(r, 'memory', worked ? 90 : 60, 'No MD file found', 'Every Claude session starts from zero, so you pay again to explain the project.', 'Create STATUS.md with four headings: Goal, Now, Next, Done when.'); continue; }
    if (worked && !m.touched) add(r, 'loop', 85, 'Work happened, but no MD file changed', 'It left no written trace, so tomorrow starts without it.', 'Finish each session with: "Update STATUS.md: what changed, what is blocked, what is next."');
    if (!m.has.goal) add(r, 'goal', 70, 'No goal is written down', 'Without a goal, any task can look like progress.', 'Add a "Goal" heading with one sentence: who it is for and the result you want.');
    if (!m.has.done) add(r, 'goal', worked ? 65 : 45, 'Nothing says when it is finished', 'Work without a finish line keeps growing.', 'Add "Done when:" with two or three things you can check by looking.');
    if (!m.has.next) add(r, 'bottleneck', 60, 'No next step is listed', 'The first minutes of each session go to deciding what to do.', 'Keep a "Next" heading with one to three actions, the most blocking one first.');
    if (m.emptyFiles.length) add(r, 'memory', 40, 'Some MD files are empty', `${m.emptyFiles.slice(0, 3).join(', ')}. An empty file looks finished to you and to Claude.`, 'Fill it with three lines, or delete it.');
    if (m.emptySections.length) add(r, 'memory', 30, 'Some headings have nothing under them', m.emptySections.slice(0, 3).join('; '), 'Write one line under each, or remove the heading.');
    if (!(m.done + m.open)) add(r, 'loop', 35, 'Progress cannot be measured', 'There are no checkboxes in the MD files, so nothing can be counted.', 'Turn the plan into "- [ ] task" lines and tick them as you go.');
    if (r.tokens.fresh + r.tokens.output > 400e3 && r.change.since && r.change.lines < 5) add(r, 'bottleneck', 75, 'Many tokens used, but little was written down', 'High use with few notes often means the same ground was covered more than once.', 'Before a big task, write the wanted result in one line and ask for a plan first.');
    if (r.tokens.messages > 150 && r.tokens.cached / r.tokens.messages > 200e3) add(r, 'bottleneck', 55, 'Sessions are running very long', `Each reply re-read about ${k(Math.round(r.tokens.cached / r.tokens.messages))} tokens of old conversation.`, 'Start a new session for each task and let STATUS.md carry the context.');
    if (r.kind === 'long' && !worked && m.lastEdit && Date.now() - m.lastEdit > 7 * 864e5) add(r, 'focus', 50, 'A long-term project has been quiet for over a week', 'Long-term work loses to urgent work unless it has its own slot.', 'Book 30 minutes for its first "Next" item.');
  }
  if (day.switches > 25) add(null, 'focus', 58, `You switched projects ${day.switches} times`, 'Every switch costs a few minutes of getting back in.', 'Give each project one block of time and park other ideas on the whiteboard.');
  return out.sort((a, b) => b.weight - a.weight);
}
module.exports = { coach, k };
