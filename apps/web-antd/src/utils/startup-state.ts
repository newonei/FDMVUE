export type StartupStage =
  | 'bootstrap'
  | 'menu'
  | 'permission'
  | 'preferences'
  | 'route';

export type StartupFailure = 'initialization' | 'permission' | 'route';

type StartupUpdate =
  | { failure: StartupFailure }
  | { ready: true }
  | { stage: StartupStage };

let lastStage: StartupStage | undefined;
let startupFailed = false;
let startupReady = false;

function publishStartupUpdate(detail: StartupUpdate) {
  window.dispatchEvent(new CustomEvent('fdm:startup-state', { detail }));
}

export function setStartupStage(stage: StartupStage) {
  if (startupReady || startupFailed || lastStage === stage) return;
  lastStage = stage;
  publishStartupUpdate({ stage });
}

export function reportStartupFailure(failure: StartupFailure) {
  if (startupReady || startupFailed) return;
  startupFailed = true;
  publishStartupUpdate({ failure });
}

export function finishStartup() {
  if (startupReady) return;
  startupReady = true;
  publishStartupUpdate({ ready: true });
}
