import { defineContentScript } from 'wxt/utils/define-content-script';
import { mountExtensionController } from '../ui/controller';

export default defineContentScript({
  matches: ['https://x.com/*', 'https://twitter.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    const controllerPromise = mountExtensionController(document);
    ctx.onInvalidated(() => {
      void controllerPromise.then((ctrl) => ctrl.destroy());
    });
  },
});
