// Known services: the sites where their codes are entered and a brand color for the avatar.
// Keys are normalized issuer names (lower case, letters and digits only).
// Domains listed here are trusted for automatic filling.
export const BRANDS = {
  google: { d: ['google.com', 'accounts.google.com'], c: '#4285F4' },
  gmail: { d: ['google.com'], c: '#EA4335' },
  github: { d: ['github.com'], c: '#24292F' },
  gitlab: { d: ['gitlab.com'], c: '#FC6D26' },
  bitbucket: { d: ['bitbucket.org', 'atlassian.com'], c: '#2684FF' },
  atlassian: { d: ['atlassian.com', 'atlassian.net'], c: '#0052CC' },
  microsoft: { d: ['microsoft.com', 'live.com', 'microsoftonline.com'], c: '#00A4EF' },
  azure: { d: ['microsoftonline.com', 'azure.com'], c: '#0078D4' },
  amazon: { d: ['amazon.com', 'amazon.com.tr', 'amazon.de', 'amazon.co.uk'], c: '#FF9900' },
  aws: { d: ['aws.amazon.com', 'signin.aws.amazon.com', 'amazon.com'], c: '#FF9900' },
  amazonwebservices: { d: ['aws.amazon.com', 'amazon.com'], c: '#FF9900' },
  apple: { d: ['apple.com', 'icloud.com'], c: '#555555' },
  facebook: { d: ['facebook.com'], c: '#1877F2' },
  meta: { d: ['facebook.com', 'meta.com'], c: '#0866FF' },
  instagram: { d: ['instagram.com'], c: '#E4405F' },
  twitter: { d: ['twitter.com', 'x.com'], c: '#1DA1F2' },
  x: { d: ['x.com', 'twitter.com'], c: '#111111' },
  linkedin: { d: ['linkedin.com'], c: '#0A66C2' },
  discord: { d: ['discord.com'], c: '#5865F2' },
  slack: { d: ['slack.com'], c: '#4A154B' },
  reddit: { d: ['reddit.com'], c: '#FF4500' },
  twitch: { d: ['twitch.tv'], c: '#9146FF' },
  tiktok: { d: ['tiktok.com'], c: '#111111' },
  snapchat: { d: ['snapchat.com'], c: '#FFFC00' },
  pinterest: { d: ['pinterest.com'], c: '#E60023' },
  dropbox: { d: ['dropbox.com'], c: '#0061FF' },
  box: { d: ['box.com'], c: '#0061D5' },
  notion: { d: ['notion.so', 'notion.com'], c: '#111111' },
  figma: { d: ['figma.com'], c: '#A259FF' },
  adobe: { d: ['adobe.com'], c: '#FA0F00' },
  paypal: { d: ['paypal.com'], c: '#003087' },
  stripe: { d: ['stripe.com'], c: '#635BFF' },
  wise: { d: ['wise.com'], c: '#9FE870' },
  revolut: { d: ['revolut.com'], c: '#0075EB' },
  coinbase: { d: ['coinbase.com'], c: '#0052FF' },
  binance: { d: ['binance.com', 'binance.tr', 'trbinance.com'], c: '#F0B90B' },
  kraken: { d: ['kraken.com'], c: '#5741D9' },
  kucoin: { d: ['kucoin.com'], c: '#23AF91' },
  bybit: { d: ['bybit.com'], c: '#F7A600' },
  okx: { d: ['okx.com'], c: '#111111' },
  btcturk: { d: ['btcturk.com'], c: '#1C5AD3' },
  paribu: { d: ['paribu.com'], c: '#4BC57B' },
  cloudflare: { d: ['cloudflare.com'], c: '#F38020' },
  digitalocean: { d: ['digitalocean.com'], c: '#0080FF' },
  heroku: { d: ['heroku.com'], c: '#430098' },
  vercel: { d: ['vercel.com'], c: '#111111' },
  netlify: { d: ['netlify.com'], c: '#00C7B7' },
  npm: { d: ['npmjs.com'], c: '#CB3837' },
  docker: { d: ['docker.com'], c: '#2496ED' },
  dockerhub: { d: ['docker.com'], c: '#2496ED' },
  hetzner: { d: ['hetzner.com', 'hetzner.cloud'], c: '#D50C2D' },
  ovh: { d: ['ovh.com', 'ovhcloud.com'], c: '#123F6D' },
  linode: { d: ['linode.com'], c: '#00A95C' },
  godaddy: { d: ['godaddy.com'], c: '#1BDBDB' },
  namecheap: { d: ['namecheap.com'], c: '#DE3723' },
  steam: { d: ['steampowered.com', 'steamcommunity.com'], c: '#1B2838' },
  epicgames: { d: ['epicgames.com'], c: '#2A2A2A' },
  ubisoft: { d: ['ubisoft.com'], c: '#0070FF' },
  ea: { d: ['ea.com'], c: '#FF4747' },
  battlenet: { d: ['battle.net', 'blizzard.com'], c: '#148EFF' },
  blizzard: { d: ['battle.net', 'blizzard.com'], c: '#148EFF' },
  nintendo: { d: ['nintendo.com'], c: '#E60012' },
  playstation: { d: ['playstation.com', 'sony.com'], c: '#003791' },
  xbox: { d: ['xbox.com', 'live.com', 'microsoft.com'], c: '#107C10' },
  riotgames: { d: ['riotgames.com'], c: '#D32936' },
  proton: { d: ['proton.me', 'protonmail.com'], c: '#6D4AFF' },
  protonmail: { d: ['proton.me', 'protonmail.com'], c: '#6D4AFF' },
  tutanota: { d: ['tuta.com', 'tutanota.com'], c: '#A01E20' },
  zoho: { d: ['zoho.com', 'zoho.eu'], c: '#E42527' },
  yahoo: { d: ['yahoo.com'], c: '#6001D2' },
  shopify: { d: ['shopify.com', 'myshopify.com'], c: '#7AB55C' },
  wordpress: { d: ['wordpress.com'], c: '#21759B' },
  ebay: { d: ['ebay.com'], c: '#E53238' },
  etsy: { d: ['etsy.com'], c: '#F1641E' },
  zoom: { d: ['zoom.us'], c: '#0B5CFF' },
  salesforce: { d: ['salesforce.com', 'force.com'], c: '#00A1E0' },
  hubspot: { d: ['hubspot.com'], c: '#FF7A59' },
  mailchimp: { d: ['mailchimp.com'], c: '#FFE01B' },
  okta: { d: ['okta.com'], c: '#007DC1' },
  bitwarden: { d: ['bitwarden.com'], c: '#175DDC' },
  '1password': { d: ['1password.com'], c: '#0094F5' },
  lastpass: { d: ['lastpass.com'], c: '#D32D27' },
  openai: { d: ['openai.com', 'chatgpt.com'], c: '#10A37F' },
  patreon: { d: ['patreon.com'], c: '#FF424D' },
  kick: { d: ['kick.com'], c: '#53FC18' },
  trendyol: { d: ['trendyol.com'], c: '#F27A1A' },
  hepsiburada: { d: ['hepsiburada.com'], c: '#FF6000' },
  turkiye: { d: ['turkiye.gov.tr'], c: '#E30A17' },
  edevlet: { d: ['turkiye.gov.tr'], c: '#E30A17' },
  mexc: { d: ['mexc.com'], c: '#1972E2' },
  gateio: { d: ['gate.io', 'gate.com'], c: '#2354E6' },
  htx: { d: ['htx.com'], c: '#1B5AFE' },
  bitget: { d: ['bitget.com'], c: '#00F0FF' },
  cryptomus: { d: ['cryptomus.com'], c: '#111111' },
  iproyal: { d: ['iproyal.com'], c: '#2D2DE5' },
  dodopayments: { d: ['dodopayments.com'], c: '#111111' },
  bitskins: { d: ['bitskins.com'], c: '#1D2333' },
  propellerads: { d: ['propellerads.com'], c: '#1A6CFF' },
  propeller: { d: ['propellerads.com'], c: '#1A6CFF' },
};

export function normalizeIssuer(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\.(com|net|org|io|me|co|app|dev|tr)$/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function brandFor(issuer) {
  return BRANDS[normalizeIssuer(issuer)] || null;
}

/**
 * The BRANDS key for an account, or ''. Falls back to the first word of the label
 * for entries saved without an issuer ("MEXC(jo***e@gmail.com)").
 */
export function brandKey(account) {
  const byIssuer = normalizeIssuer(account?.issuer);
  if (BRANDS[byIssuer]) return byIssuer;
  if (account?.issuer) return '';
  const word = normalizeIssuer(String(account?.label || '').trim().split(/[\s(:@/|,-]/)[0]);
  return BRANDS[word] ? word : '';
}
