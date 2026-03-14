import { initClarity } from '../lib/clarity';

let themeAppPromise: Promise<typeof import('./theme-app')> | null = null;

initClarity();

function loadThemeApp() {
  if (!themeAppPromise) {
    themeAppPromise = import('./theme-app');
  }

  return themeAppPromise;
}

function mountWhenVisible(rootElement: HTMLElement) {
  const mount = () => {
    void loadThemeApp().then(({ mountThemeConfigurator }) => {
      mountThemeConfigurator(rootElement);
    });
  };

  if (!('IntersectionObserver' in window)) {
    mount();
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) {
        return;
      }

      observer.disconnect();
      mount();
    });
  }, {
    rootMargin: '240px',
  });

  observer.observe(rootElement);
}

document.querySelectorAll<HTMLElement>('[data-stacked-configurator-root]').forEach((rootElement) => {
  mountWhenVisible(rootElement);
});
