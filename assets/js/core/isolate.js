const TRIED = 'nx.isolate.tried';

export const isolated = () => !!self.crossOriginIsolated;

async function activated(reg) {
  const sw = reg.active || reg.waiting || reg.installing;
  if (!sw || sw.state === 'activated') return;
  await new Promise((done) => sw.addEventListener('statechange', () => { if (sw.state === 'activated') done(); }));
}

export async function prepare(route) {
  if (!('serviceWorker' in navigator) || sessionStorage.getItem(TRIED) === route) return false;
  try {
    await activated(await navigator.serviceWorker.register(`${route}coi-sw.js`, { scope: route }));
  } catch {
    return false;
  }
  sessionStorage.setItem(TRIED, route);
  return true;
}

export function settled() {
  if (isolated()) sessionStorage.removeItem(TRIED);
}
