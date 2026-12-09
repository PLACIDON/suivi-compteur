// Créneau d'envoi des alertes programmées, à l'heure du Cameroun (UTC+1).
// GitHub lance les tâches programmées avec du retard, parfois de plusieurs heures : la tâche passe donc
// plusieurs fois, et ce registre (table alertes_envois) garantit un seul envoi par créneau.
//   avant 17 h : créneau « matin », on annonce les coupures du jour ;
//   à partir de 17 h : créneau « soir », on annonce celles du lendemain.
// Un passage du soir arrivé après minuit compte pour le matin suivant, ce qui annonce bien les coupures du jour.
const BASE = 'https://byezbuxezwhfjyomnial.supabase.co/rest/v1/alertes_envois';

export function creneau(maintenant = Date.now()) {
  const ici = new Date(maintenant + 3600e3);
  const auj = ici.toISOString().slice(0, 10);
  const dem = new Date(ici.getTime() + 86400e3).toISOString().slice(0, 10);
  const soir = ici.getUTCHours() >= 17;
  return { auj, dem, soir, nom: auj + (soir ? '-soir' : '-matin') };
}

// Réserve le créneau : vrai si c'est à nous d'envoyer, faux s'il est déjà fait.
// Base injoignable : on envoie quand même (un doublon vaut mieux qu'une alerte perdue).
export async function reserver(cle, nom) {
  cle = (cle || '').replace(/\s+/g, '');
  if (!cle) return true;
  try {
    const r = await fetch(BASE + '?on_conflict=creneau', {
      method: 'POST',
      headers: { apikey: cle, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify({ creneau: nom }),
    });
    if (!r.ok) return true;
    const j = await r.json();
    return Array.isArray(j) && j.length > 0;
  } catch (e) { return true; }
}

// Libère le créneau après un échec d'envoi, pour que le passage suivant réessaie.
export async function liberer(cle, nom) {
  cle = (cle || '').replace(/\s+/g, '');
  if (!cle) return;
  try { await fetch(BASE + '?creneau=eq.' + encodeURIComponent(nom), { method: 'DELETE', headers: { apikey: cle } }); } catch (e) {}
}
