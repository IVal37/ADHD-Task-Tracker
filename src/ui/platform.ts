/** An iPhone showing the app in a browser tab, where tasks would not follow it to the home screen. */
export function isIphoneTab(userAgent: string, standalone: boolean): boolean {
  return /iPhone|iPod/.test(userAgent) && !standalone
}

export function inIphoneTab(): boolean {
  // `navigator.standalone` is Safari's own flag. The media query covers other browsers.
  const standalone = (navigator as { standalone?: boolean }).standalone === true
    || window.matchMedia('(display-mode: standalone)').matches
  return isIphoneTab(navigator.userAgent, standalone)
}
