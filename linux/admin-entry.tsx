import{mountAdmin}from'../desktop/admin-entry';import{FileManager,WebTerminal,LinuxSettings}from'./Tools';
(window as any).tongpinServerViews={files:FileManager,terminal:WebTerminal,settings:LinuxSettings};mountAdmin();
