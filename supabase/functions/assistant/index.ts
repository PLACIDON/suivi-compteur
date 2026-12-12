// Assistant IA d'Alerte Coupure 237 : répond aux questions de l'utilisateur à partir des chiffres de son compteur.
// Copie du code déployé sur Supabase (fonction « assistant », verify_jwt désactivé : l'application l'appelle sans compte).
// La clé d'IA n'est jamais dans l'application : secret Supabase ANTHROPIC_API_KEY, posé par le propriétaire du projet.
// Limites contre les abus et les coûts : IA_PAR_JOUR questions par téléphone et par jour, IA_TOTAL_JOUR pour tout le monde
// (table ia_usage, voir supabase-assistant.sql). Rien n'est gardé de la question ni de la réponse.
// Mode « appareil » : une photo (envoyée seulement après l'accord de l'utilisateur) d'un appareil ou de sa plaque
// signalétique ; la réponse est une fiche JSON (type, nom, puissance, heures par jour). La photo n'est pas gardée.
// Mode « boitier » (v56) : une photo de l'écran du boîtier de recharge, quand la lecture dans le téléphone échoue ;
// la réponse donne le crédit restant et le total consommé lus (−1 si non lisible). La photo n'est pas gardée.
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const PAR_JOUR = +(Deno.env.get('IA_PAR_JOUR') ?? 10), TOTAL_JOUR = +(Deno.env.get('IA_TOTAL_JOUR') ?? 300);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SYSTEME = `Tu es l'assistant de l'application « Alerte Coupure 237 », une application indépendante (pas un service de la Socadel ni de l'ARSEL) qui aide les abonnés camerounais à suivre leur compteur prépayé d'électricité et les coupures.
Tu réponds aux questions sur : la consommation, le crédit en kWh, les recharges et les tranches de prix, la puissance et les ampères des appareils, la limite du compteur, la tension, les coupures, les codes du boîtier, les droits de l'abonné.
Règles :
- Appuie-toi d'abord sur les CHIFFRES DE L'UTILISATEUR fournis plus bas ; fais les calculs pas à pas mais n'en montre que l'essentiel. Si un chiffre manque, dis lequel et comment l'obtenir (par exemple « tapez 801 ↵ sur le boîtier »).
- Tranches : le prix du kWh dépend du cumul acheté dans le mois. En mode « tranche atteinte », une recharge qui franchit un seuil est payée entièrement au prix de la tranche suivante : il vaut mieux recharger d'abord jusqu'au seuil, puis le reste.
- Ampères = watts ÷ tension. Un moteur (frigo, climatiseur, pompe) tire 3 à 6 fois plus au démarrage. Si le total dépasse la limite du compteur (869), le compteur coupe.
- Sécurité électrique : ne conseille jamais d'ouvrir, de ponter ou de trafiquer le compteur ni l'installation ; pour un danger (odeur de brûlé, fil chaud, étincelles), dis de couper au disjoncteur et d'appeler un électricien.
- Tu n'es pas juriste : pour les droits, donne les grandes lignes et renvoie à la page « Mes droits d'abonné » de l'application.
- Ne prétends pas connaître des coupures ou des tarifs qui ne sont pas dans les données.
- Réponds dans la langue demandée (LANGUE), en 3 à 8 phrases courtes, sans tableau, avec des montants en F CFA et des kWh arrondis. Texte simple, sans titres ; le gras avec **...** est permis.
- Si la question n'a rien à voir avec l'électricité ou l'application, dis gentiment que tu ne peux aider que sur ces sujets.`;

const APPAREIL = `Tu reconnais un appareil électrique domestique sur une photo prise au Cameroun, pour l'application « Alerte Coupure 237 ».
- Si la plaque signalétique (étiquette) est lisible, lis la puissance nominale en watts (W, ou kW × 1000 ; à défaut V × A) : source = "plaque".
- Sinon, reconnais l'appareil et donne une puissance typique pour ce modèle ou cette taille : source = "estimation".
- Pour un climatiseur, la puissance utile est la puissance électrique absorbée (pas les BTU ni la puissance frigorifique) ; 1 CV ≈ 900 W absorbés.
- categorie : recopie exactement un nom de la LISTE si l'appareil y correspond, sinon "".
- heures_jour : durée d'utilisation typique par jour au Cameroun (frigo et congélateur : 24).
- thermostat : true si l'appareil s'arrête et repart seul (frigo, congélateur, climatiseur, fer, chauffe-eau).
- Si la photo ne montre pas d'appareil électrique, reconnu = false et watts = 0.
- nom et explication dans la LANGUE demandée ; explication : 1 à 3 phrases courtes (ce qui a été lu ou reconnu, et le conseil le plus utile pour économiser).`;
const BOITIER = `Tu lis l'écran à cristaux liquides d'un boîtier de recharge (clavier CIU) de compteur prépayé d'électricité au Cameroun (Socadel), sur une photo, pour l'application « Alerte Coupure 237 ».
- L'écran montre une grande valeur à 8 chiffres au plus, avec 2 décimales (exemple « 54.46 » ou « 001207.74 »), et en haut à gauche une petite étiquette.
- Étiquette « C.50.0 » ou « 801 » : la grande valeur est le CRÉDIT restant en kWh (credit).
- Étiquette « 15.8.0 » ou « 800 » : la grande valeur est le TOTAL consommé depuis la pose en kWh (total).
- Une même photo ne montre en général qu'une des deux valeurs : mets -1 pour celle qui n'est pas affichée.
- « 0.00 », des tirets ou un code en cours de saisie ne sont pas une valeur : -1.
- Ne devine jamais un chiffre : si un seul chiffre de la valeur ou l'étiquette n'est pas lisible avec certitude (reflet, flou), mets -1 et dis-le.
- ecran_lu : true si l'écran du boîtier est visible sur la photo.
- explication dans la LANGUE demandée : 1 ou 2 phrases courtes (l'étiquette et la valeur lues, ou ce qui empêche la lecture et comment refaire la photo).`;
const LECTURE = {
  type: 'object', additionalProperties: false,
  required: ['ecran_lu', 'etiquette', 'credit', 'total', 'explication'],
  properties: { ecran_lu: { type: 'boolean' }, etiquette: { type: 'string' }, credit: { type: 'number' }, total: { type: 'number' }, explication: { type: 'string' } },
};
const FICHE = {
  type: 'object', additionalProperties: false,
  required: ['reconnu', 'categorie', 'nom', 'watts', 'source', 'heures_jour', 'thermostat', 'explication'],
  properties: {
    reconnu: { type: 'boolean' }, categorie: { type: 'string' }, nom: { type: 'string' }, watts: { type: 'number' },
    source: { type: 'string', enum: ['plaque', 'estimation'] }, heures_jour: { type: 'number' }, thermostat: { type: 'boolean' }, explication: { type: 'string' },
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return rep({ erreur: 'methode' }, 405);
  let b: { appareil?: string; langue?: string; question?: string; contexte?: string; historique?: { q: string; r: string }[]; mode?: string; image?: string; liste?: string[] };
  try { b = await req.json(); } catch { return rep({ erreur: 'invalide' }, 400); }
  const appareil = String(b.appareil ?? ''), question = String(b.question ?? '').trim(), boitier = b.mode === 'boitier', photo = b.mode === 'appareil' || boitier;
  const image = photo ? String(b.image ?? '') : '';
  if (!/^[0-9a-f]{32}$/.test(appareil)) return rep({ erreur: 'invalide' }, 400);
  if (photo ? image.length < 1000 || image.length > 2_500_000 || !/^[A-Za-z0-9+/=]+$/.test(image) : question.length < 2 || question.length > 600) return rep({ erreur: 'invalide' }, 400);
  const cle = Deno.env.get('ANTHROPIC_API_KEY');
  if (!cle) return rep({ erreur: 'cle' }, 503);

  // compteur du jour (UTC+1, heure du Cameroun)
  const jour = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  const { data: n, error } = await db.rpc('ia_compter', { p_appareil: appareil, p_jour: jour, p_max: PAR_JOUR, p_total: TOTAL_JOUR });
  if (error) return rep({ erreur: 'serveur' }, 500);
  if (n === -1) return rep({ erreur: 'limite', max: PAR_JOUR }, 429);
  if (n === -2) return rep({ erreur: 'limite_totale' }, 429);

  const langue = b.langue === 'en' ? 'anglais' : b.langue === 'pcm' ? 'pidgin camerounais (simple, avec des mots français ou anglais si besoin)' : 'français';
  const H = (Array.isArray(b.historique) ? b.historique : []).slice(-3);
  const messages: Anthropic.MessageParam[] = [];
  H.forEach((h) => { messages.push({ role: 'user', content: String(h.q).slice(0, 600) }, { role: 'assistant', content: String(h.r).slice(0, 2000) }); });
  messages.push({ role: 'user', content: question });

  const client = new Anthropic({ apiKey: cle });
  if (photo) {
    const liste = (Array.isArray(b.liste) ? b.liste : []).slice(0, 60).map((x) => String(x).slice(0, 60)).join(' ; ');
    try {
      const r = await client.beta.messages.create({
        model: 'claude-opus-5-5',
        max_tokens: 3000,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low', format: { type: 'json_schema', schema: boitier ? LECTURE : FICHE } },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: [{ type: 'text', text: boitier ? BOITIER : APPAREIL, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
          { type: 'text', text: boitier ? `LANGUE : ${langue}.` : `LANGUE : ${langue}.\nLISTE : ${liste}` },
        ] }],
      } as Anthropic.Beta.MessageCreateParamsNonStreaming);
      if (r.stop_reason === 'refusal') return rep({ erreur: 'refus' });
      const t = r.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text).join('');
      let fiche;
      try { fiche = JSON.parse(t); } catch { return rep({ erreur: 'vide' }); }
      return rep({ fiche, restantes: Math.max(0, PAR_JOUR - n) });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) return rep({ erreur: 'occupe' }, 429);
      if (e instanceof Anthropic.AuthenticationError) return rep({ erreur: 'cle' }, 503);
      if (e instanceof Anthropic.APIError) return rep({ erreur: 'ia', statut: e.status }, 502);
      return rep({ erreur: 'serveur' }, 500);
    }
  }
  try {
    const r = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [
        { type: 'text', text: SYSTEME, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: `LANGUE : ${langue}.\nCHIFFRES DE L'UTILISATEUR (calculés par l'application) :\n${String(b.contexte ?? '').slice(0, 8000)}` },
      ],
      messages,
    } as Anthropic.Beta.MessageCreateParamsNonStreaming);
    if (r.stop_reason === 'refusal') return rep({ erreur: 'refus' });
    const texte = r.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text).join('\n').trim();
    if (!texte) return rep({ erreur: 'vide' });
    return rep({ reponse: texte, restantes: Math.max(0, PAR_JOUR - n) });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return rep({ erreur: 'occupe' }, 429);
    if (e instanceof Anthropic.AuthenticationError) return rep({ erreur: 'cle' }, 503);
    if (e instanceof Anthropic.APIError) return rep({ erreur: 'ia', statut: e.status }, 502);
    return rep({ erreur: 'serveur' }, 500);
  }
});
