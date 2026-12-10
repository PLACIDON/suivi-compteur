// Assistant IA d'Alerte Coupure 237 : répond aux questions de l'utilisateur à partir des chiffres de son compteur.
// Copie du code déployé sur Supabase (fonction « assistant », verify_jwt désactivé : l'application l'appelle sans compte).
// La clé d'IA n'est jamais dans l'application : secret Supabase ANTHROPIC_API_KEY, posé par le propriétaire du projet.
// Limites contre les abus et les coûts : IA_PAR_JOUR questions par téléphone et par jour, IA_TOTAL_JOUR pour tout le monde
// (table ia_usage, voir supabase-assistant.sql). Rien n'est gardé de la question ni de la réponse.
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return rep({ erreur: 'methode' }, 405);
  let b: { appareil?: string; langue?: string; question?: string; contexte?: string; historique?: { q: string; r: string }[] };
  try { b = await req.json(); } catch { return rep({ erreur: 'invalide' }, 400); }
  const appareil = String(b.appareil ?? ''), question = String(b.question ?? '').trim();
  if (!/^[0-9a-f]{32}$/.test(appareil) || question.length < 2 || question.length > 600) return rep({ erreur: 'invalide' }, 400);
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
