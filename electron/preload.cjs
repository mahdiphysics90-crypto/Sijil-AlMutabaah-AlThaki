const { contextBridge } = require('electron');

// No Node.js APIs are exposed to the application page.
contextBridge.exposeInMainWorld('smartSchoolDesktop', {
  platform: process.platform,
  appName: 'SmartSchool'
});
