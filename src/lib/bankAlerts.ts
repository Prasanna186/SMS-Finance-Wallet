import { Capacitor, registerPlugin } from '@capacitor/core';

export type AlertState = { enabled: boolean; count:number; alerts: {id:string; text:string}[] };
export const androidAlerts = Capacitor.getPlatform() === 'android';
export const bankAlerts = registerPlugin<{
  enable(options:{uid:string}): Promise<AlertState>;
  disable(): Promise<void>;
  review(options:{uid:string; remove?:string[]; includeAlerts?:boolean}): Promise<AlertState>;
}>('BankAlerts');
