import crypto from 'node:crypto';

type SesArgs = {
  region: string;
  key: string;
  secret: string;
  from: string;
  to: string;
  subject: string;
  html: string;
};

function hmac(key: crypto.BinaryLike, data: string, algo = 'sha256') {
  return crypto.createHmac(algo, key).update(data).digest();
}
function sha256hex(data: string | Buffer) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** AWS SES SendEmail（SigV4 签名），无 SDK 依赖 */
export async function sesSendEmail(args: SesArgs) {
  const { region, key, secret, from, to, subject, html } = args;
  const host = `email.${region}.amazonaws.com`;
  const endpoint = `https://${host}/`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);

  const action = 'SendEmail';
  const version = '2010-12-01';
  const payload = new URLSearchParams({
    Action: action,
    Version: version,
    'Source': from,
    'Destination.ToAddresses.member.1': to,
    'Message.Subject.Data': subject,
    'Message.Body.Html.Data': html,
  }).toString();

  const service = 'ses';
  const algorithm = 'AWS4-HMAC-SHA256';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalRequest = [
    'POST',
    '/',
    '',
    `content-type:application/x-www-form-urlencoded\nhost:${host}\nx-amz-date:${amzDate}\n`,
    'content-type;host;x-amz-date',
    sha256hex(payload),
  ].join('\n');
  const stringToSign = [
    algorithm,
    amzDate,
    credentialScope,
    sha256hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${secret}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const auth = `${algorithm} Credential=${key}/${credentialScope}, SignedHeaders=content-type;host;x-amz-date, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Amz-Date': amzDate,
      Authorization: auth,
    },
    body: payload,
  });
  if (!res.ok) throw new Error(`SES ${res.status}: ${await res.text()}`);
  return res.text();
}
