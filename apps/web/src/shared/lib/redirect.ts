export function safeRedirect(target: string | undefined) {
  return target?.startsWith('/') && !target.startsWith('//') ? target : '/';
}
