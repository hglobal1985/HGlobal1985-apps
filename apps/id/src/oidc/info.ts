/** 標準登入（OpenID Connect）公開的說明和驗章用的公鑰。繳作業、點餐的伺服器每十分鐘來拿一次公鑰。 */
import type { Ctx } from "../env.ts";
import { signingKeys } from "../lib/jwt.ts";
import { SCOPES } from "../registry.ts";

/** 全部的權限範圍：標準的三個，加上舊接法的九個。順序照舊。 */
export const ALL_SCOPES = ["openid", "profile", "email", ...Object.keys(SCOPES)];
const open = (seconds: number) => ({ "cache-control": `public, max-age=${seconds}`, "access-control-allow-origin": "*" });

export const jwks = async (c: Ctx): Promise<Response> => Response.json({ keys: (await signingKeys(c.env)).all }, { headers: open(900) });
export const discovery = (c: Ctx): Response =>
  Response.json(
    {
      issuer: c.issuer,
      authorization_endpoint: `${c.issuer}/oauth/authorize`,
      token_endpoint: `${c.issuer}/oauth/token`,
      userinfo_endpoint: `${c.issuer}/oauth/userinfo`,
      jwks_uri: `${c.issuer}/oauth/jwks`,
      end_session_endpoint: `${c.issuer}/oauth/logout`,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: ALL_SCOPES,
      claims_supported: ["sub", "iss", "aud", "exp", "iat", "auth_time", "nonce", "sid", "azp", "name", "picture", "updated_at", "email", "email_verified", "previous_subs"],
      prompt_values_supported: ["none", "login", "consent", "select_account"],
      authorization_response_iss_parameter_supported: true,
      frontchannel_logout_supported: false,
      backchannel_logout_supported: false,
    },
    { headers: open(3600) },
  );
