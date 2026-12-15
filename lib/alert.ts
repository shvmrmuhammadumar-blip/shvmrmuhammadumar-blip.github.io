import { Alert as NativeAlert, Platform } from 'react-native';
import type { AlertButton } from 'react-native';
import { getUserFacingError, type UserFacingErrorContext } from './user-facing-error';

export type AlertPayload = { title: string; message?: string; buttons?: AlertButton[] };

type Listener = (payload: AlertPayload) => void;
let listener: Listener | null = null;
const pendingAlerts: AlertPayload[] = [];

export function subscribeAlert(fn: Listener) {
  listener = fn;
  while (pendingAlerts.length) fn(pendingAlerts.shift()!);
  return () => {
    if (listener === fn) listener = null;
  };
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    const context: UserFacingErrorContext = /login|log in|sign in/i.test(title)
      ? 'auth'
      : /upload|photo|file/i.test(title)
        ? 'upload'
        : /message|send/i.test(title)
          ? 'send'
          : /delete|remove/i.test(title)
            ? 'delete'
            : /save|update/i.test(title)
              ? 'save'
              : /load|open|refresh/i.test(title)
                ? 'load'
                : 'generic';
    const safeMessage = message ? getUserFacingError(message, { context, operation: title }) : message;
    const payload: AlertPayload = { title, message: safeMessage, buttons };
    if (listener) {
      listener(payload);
      return;
    }

    // NativeAlert is the platform fallback only on iOS/Android. On web, queue
    // the message until LumoAlertHost subscribes instead of opening window.alert().
    if (Platform.OS !== 'web') {
      NativeAlert.alert(title, safeMessage, buttons);
      return;
    }
    pendingAlerts.push(payload);
  },
};
