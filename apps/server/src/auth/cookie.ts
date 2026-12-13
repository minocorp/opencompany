import { generateCookie } from 'hono/cookie';
import { parse } from 'hono/utils/cookie';

const name = 'oc_session';

export const sessionCookie = {
  read(headers: Headers) {
    return parse(headers.get('cookie') ?? '', name)[name] ?? null;
  },
  set(token: string, expires: Date, secure: boolean) {
    return generateCookie(name, token, {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      expires,
    });
  },
  clear(secure: boolean) {
    return generateCookie(name, '', {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: 0,
    });
  },
};
