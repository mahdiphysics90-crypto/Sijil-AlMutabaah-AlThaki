import { Capacitor, registerPlugin } from '@capacitor/core';
import { Printer } from '@bcyesil/capacitor-plugin-printer';

const SmartSchoolPrint = registerPlugin('SmartSchoolPrint');

(function registerSmartSchoolPrintBridge() {
  if (typeof window === 'undefined') return;

  const isNativeAndroid = () => {
    try {
      return Boolean(
        (Capacitor && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform()
          && typeof Capacitor.getPlatform === 'function' && Capacitor.getPlatform() === 'android')
        || window.androidBridge
      );
    } catch (_) {
      return Boolean(window.androidBridge);
    }
  };

  const smartPrintProxy = {
    isAvailable: async () => {
      if (SmartSchoolPrint && typeof SmartSchoolPrint.isAvailable === 'function') {
        return await SmartSchoolPrint.isAvailable();
      }
      if (window.Capacitor && typeof window.Capacitor.nativePromise === 'function') {
        return await window.Capacitor.nativePromise('SmartSchoolPrint', 'isAvailable', {});
      }
      return { available: false };
    },
    printHtml: async (options) => {
      const opts = options || {};
      const payload = {
        html: opts.html || opts.content || '',
        jobName: opts.jobName || opts.name || 'SmartSchool',
        orientation: opts.orientation === 'landscape' ? 'landscape' : 'portrait'
      };
      if (SmartSchoolPrint && typeof SmartSchoolPrint.printHtml === 'function') {
        return await SmartSchoolPrint.printHtml(payload);
      }
      if (window.Capacitor && typeof window.Capacitor.nativePromise === 'function') {
        return await window.Capacitor.nativePromise('SmartSchoolPrint', 'printHtml', payload);
      }
      throw new Error('SmartSchoolPrint.printHtml bridge is unavailable.');
    },
    printCurrentWebView: async (options) => {
      const opts = options || {};
      const payload = {
        jobName: opts.jobName || opts.name || 'SmartSchool',
        orientation: opts.orientation === 'landscape' ? 'landscape' : 'portrait'
      };
      if (SmartSchoolPrint && typeof SmartSchoolPrint.printCurrentWebView === 'function') {
        return await SmartSchoolPrint.printCurrentWebView(payload);
      }
      if (window.Capacitor && typeof window.Capacitor.nativePromise === 'function') {
        return await window.Capacitor.nativePromise('SmartSchoolPrint', 'printCurrentWebView', payload);
      }
      throw new Error('SmartSchoolPrint.printCurrentWebView bridge is unavailable.');
    }
  };

  window.SmartSchoolPrintPlugin = smartPrintProxy;

  window.SmartSchoolPrinter = {
    source: 'smartschool-capacitor7-registerPlugin-v24.2.9',
    isNativeAndroid,
    printHtml: smartPrintProxy.printHtml,
    printCurrentWebView: smartPrintProxy.printCurrentWebView,
    print: async (options) => {
      const opts = options || {};
      const html = opts.html || opts.content || '';
      const jobName = opts.jobName || opts.name || 'SmartSchool';
      const orientation = opts.orientation === 'landscape' ? 'landscape' : 'portrait';
      try {
        return await smartPrintProxy.printHtml({ html, jobName, orientation });
      } catch (primaryErr) {
        if (Printer && typeof Printer.print === 'function') {
          return await Printer.print({ content: html, name: jobName, orientation });
        }
        const cap = window.Capacitor;
        if (cap && cap.Plugins && cap.Plugins.Printer && typeof cap.Plugins.Printer.print === 'function') {
          return await cap.Plugins.Printer.print({ content: html, name: jobName, orientation });
        }
        if (cap && typeof cap.nativePromise === 'function') {
          return await cap.nativePromise('Printer', 'print', { content: html, name: jobName, orientation });
        }
        throw primaryErr;
      }
    }
  };
})();
