import Clarity from '@microsoft/clarity';

const CLARITY_PROJECT_ID = 'vvd7bd2hig';

function hasInitializedClarity() {
  return Boolean((window as Window & { __stackedClarityInitialized?: boolean }).__stackedClarityInitialized);
}

function markClarityInitialized() {
  (window as Window & { __stackedClarityInitialized?: boolean }).__stackedClarityInitialized = true;
}

export function initClarity() {
  if (typeof window === 'undefined' || hasInitializedClarity()) {
    return;
  }

  Clarity.init(CLARITY_PROJECT_ID);
  markClarityInitialized();
}
