import {readFileSync} from "node:fs";
const s=readFileSync(process.argv[2],"utf8");
const clean=s.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,"[JWT REDACTED]").replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g,"[KEY REDACTED]").replace(/(?:postgres(?:ql)?):\/\/[^\s"']+/g,"[DB URL REDACTED]").replace(/(?:password|refresh_token|access_token|authorization|nonce|code_hash|service_role_key|anon_key|secret_key|publishable_key)\s*[:=]\s*[^\r\n]+/gi,"[CREDENTIAL REDACTED]").replace(/#\/live\/join\/(?:reader|projection|player)\/[a-f0-9]{64}/g,"[INVITATION REDACTED]");
console.log(clean.slice(-16000));
