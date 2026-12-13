/* SmartSchool Android Print Bridge Bundle v24.2.9 (Capacitor 7 SmartSchoolPrint + Printer fallback) */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  function callNative(pluginName, methodName, payload) {
    var cap = window.Capacitor;
    if (cap && cap.Plugins && cap.Plugins[pluginName] && typeof cap.Plugins[pluginName][methodName] === 'function') {
      return cap.Plugins[pluginName][methodName](payload);
    }
    if (cap && typeof cap.nativePromise === 'function') {
      return cap.nativePromise(pluginName, methodName, payload);
    }
    return Promise.reject(new Error(pluginName + '.' + methodName + ' native bridge is unavailable.'));
  }

  var smartPrintProxy = {
    isAvailable: function () {
      return callNative('SmartSchoolPrint', 'isAvailable', {});
    },
    printHtml: function (options) {
      var opts = options || {};
      return callNative('SmartSchoolPrint', 'printHtml', {
        html: opts.html || opts.content || '',
        jobName: opts.jobName || opts.name || 'SmartSchool',
        orientation: opts.orientation === 'landscape' ? 'landscape' : 'portrait'
      });
    },
    printCurrentWebView: function (options) {
      var opts = options || {};
      return callNative('SmartSchoolPrint', 'printCurrentWebView', {
        jobName: opts.jobName || opts.name || 'SmartSchool',
        orientation: opts.orientation === 'landscape' ? 'landscape' : 'portrait'
      });
    }
  };

  window.SmartSchoolPrintPlugin = smartPrintProxy;

  window.SmartSchoolPrinter = {
    source: 'smartschool-native-bridge-v24.2.9',
    printHtml: smartPrintProxy.printHtml,
    printCurrentWebView: smartPrintProxy.printCurrentWebView,
    print: function (options) {
      var opts = options || {};
      var html = opts.html || opts.content || '';
      var jobName = opts.jobName || opts.name || 'SmartSchool';
      var orientation = opts.orientation === 'landscape' ? 'landscape' : 'portrait';
      return smartPrintProxy.printHtml({ html: html, jobName: jobName, orientation: orientation }).catch(function () {
        return callNative('Printer', 'print', { content: html, name: jobName, orientation: orientation });
      });
    }
  };
})();
