// A press asks the core what to do next. The core owns the sequence, the confirmations and the undo.
// The host outlives a theme, so changing space while working doesn't leave Stop in an old sidebar.
import type { Rt } from '../runtime.ts';
import { privateFront, type AddOn } from '../add-ons.ts';
import { UNDO_MS } from './undo.ts';

type Job = { stop: boolean, toast?: string | null, question?: { id: string, answer(yes: boolean): void } };
type Window = { rt: Rt, job?: Job };
const windows = new WeakMap<Rt['host'], Window>();

export function addOnRunner(rt: Rt) {
  const { host } = rt;
  const here = windows.get(host) ?? { rt };
  here.rt = rt;
  windows.set(host, here);

  function respond(id: unknown, action: unknown) {
    const q = here.job?.question;
    if (!q || q.id !== id) return false;
    q.answer(action === 'allow');
    return true;
  }
  function confirm(job: Job, q: any): Promise<boolean> {
    const id = 'personal-' + q.id;
    return new Promise(resolve => {
      job.question = { id, answer(yes) { delete job.question; resolve(yes); } };
      here.rt.setUi({ prompt: {
        id, title: q.title, text: q.text || q.title, actions: [
          { id: 'cancel', label: 'Cancel' }, { id: 'allow', label: q.main.words, primary: true },
        ],
      } });
    });
  }

  async function ask(row: AddOn) {
    if (!host.ask) return rt.showToast('Open Ask to connect your AI.');
    rt.setUi({ ask: 'talk' });
    // Show the picker in full if there's no AI. Only a turn actually starting needs the small bar.
    await host.askScript?.();
    const leave = host.onAsk?.(push => {
      if (push.type !== 'ask' || !push.add.some((a: any) => a?.turn && a.turn.who !== 'person')) return;
      queueMicrotask(() => here.rt.behaviors.ask.minimizeRunning());
      leave?.();
    });
    const result = await host.ask('ask.send', { addOn: row.id, revision: row.revision });
    if (!result.ok) here.rt.showToast(result.error);
    // A connection card can be the answer, or this window can close before the app replies.
    here.rt.win.setTimeout(() => leave?.(), 3000);
  }

  function show(place: string, id?: string) {
    const run = (name: string, arg?: string) => here.rt.dispatch(name, arg, 'behavior');
    switch (place) {
      case 'history': return run('activity.history');
      case 'settings': return run('settings.open');
      case 'themes': return run('themes.open');
      case 'site_looks': return run('boost.gallery');
      case 'easels': if (id) return run('easel.open', id);
    }
    return run('library.section', place === 'link_rules' ? 'routing' : place);
  }

  async function run(row: AddOn, undo?: string) {
    if (here.job) return;
    if (privateFront(here.rt.state)) return here.rt.showToast('Add-ons don’t run in private windows.');
    if (row.kind === 'ask') return ask(row);
    const job: Job = { stop: false };
    here.job = job;
    const stop = () => {
      job.stop = true;
      if (job.question) {
        if (here.rt.ui.prompt?.id === job.question.id) here.rt.setUi({ prompt: null });
        job.question.answer(false);
      }
    };
    const send = (name: string, arg: object) => host.send(name, {
      ...arg, windowId: here.rt.windowId(), apps: here.rt.state?.apps?.map(({ bundleId }: { bundleId: string }) => ({ bundleId })),
      private: privateFront(here.rt.state),
    });
    const next = (run: string, arg: object) => send('addOn.next', { run, ...arg });
    try {
      let reply = await (undo ? next(undo, { takeBack: true }) : send('addOn.run', { id: row.id, revision: row.revision }));
      while (reply?.run && !reply.error) {
        if (reply.show) show(reply.show.place, reply.show.id);
        if (!reply.busy) break;
        if (job.stop || here.rt.destroyed || privateFront(here.rt.state)) {
          reply = await next(reply.run, { stop: true });
          break;
        }
        if (!job.toast) job.toast = here.rt.showToast(row.name + '…', { ms: 180000, action: { label: 'Stop', run: stop } });
        if (reply.question) {
          const yes = await confirm(job, reply.question);
          if (!yes) job.stop = true;
          reply = await next(reply.run, yes ? { yes: reply.question.id } : { stop: true });
          continue;
        }
        const action = reply.do;
        if (!action) {
          await next(reply.run, { stop: true });
          reply = { error: 'That action needs Ask.' };
          break;
        }
        const type = action.type;
        const result = type.startsWith('window.')
          ? host.perform?.(type, action.payload)
          : await host.send(type, action.payload);
        const ok = result !== undefined && result !== false;
        reply = await next(reply.run, { did: action.do, result, ok, why: ok ? undefined : host.takeFailure?.()?.error });
      }
      const current = here.rt;
      const error = reply?.error ?? (!reply && (host.takeFailure?.()?.error || 'Couldn’t run that add-on.'));
      if (reply?.undo && !undo) {
        const runId = reply.run;
        current.showToast(error || (job.stop ? 'Stopped ' : 'Ran ') + row.name,
          { ms: UNDO_MS, instead: job.toast, action: { label: 'Undo', run: () => void run(row, runId) } });
      } else {
        if (job.toast) current.hideToast(job.toast);
        if (error) current.showToast(error);
      }
    } finally { delete here.job; }
  }
  return { run, respond };
}
