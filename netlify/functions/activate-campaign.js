// Aktiverer kampanjekode for innlogget bruker.
// Rolle og abonnement kan ikke lenger skrives fra klienten (se firestore.rules),
// så aktiveringen skjer her via Admin SDK etter at ID-tokenet er verifisert.
const admin = require('firebase-admin');

if (!admin.apps.length) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}
const db = admin.firestore();

const KAMPANJEKODER = {
    'BETA2026': { type: 'premium', dager: 90, beskrivelse: 'Beta-testkode (90 dager)' },
    'LANSERING': { type: 'premium', dager: 30, beskrivelse: 'Lanseringskode (30 dager)' },
    'TEST7': { type: 'premium', dager: 7, beskrivelse: 'Testkode (7 dager)' },
    'SKOLE2026': { type: 'skolepakke', dager: 365, beskrivelse: 'Skolepakke (365 dager)' },
    'SKOLEPILOT': { type: 'skolepakke', dager: 180, beskrivelse: 'Skolepilot (180 dager)' },
    'SKOLETEST': { type: 'skolepakke', dager: 30, beskrivelse: 'Skoletest (30 dager)' }
};

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
});

exports.handler = async (event) => {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });

    const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer /, '');
    if (!token) return json(401, { error: 'Mangler innlogging.' });

    let uid;
    try {
        uid = (await admin.auth().verifyIdToken(token)).uid;
    } catch (e) {
        return json(401, { error: 'Ugyldig innlogging.' });
    }

    let kode;
    try {
        kode = String(JSON.parse(event.body).kode || '').trim().toUpperCase();
    } catch (e) {
        return json(400, { error: 'Ugyldig forespørsel.' });
    }

    const kampanje = KAMPANJEKODER[kode];
    if (!kampanje) return json(404, { error: 'Ugyldig kampanjekode.' });

    const utloper = new Date();
    utloper.setDate(utloper.getDate() + kampanje.dager);

    await db.collection('users').doc(uid).set({
        abonnement: {
            type: kampanje.type,
            status: 'active',
            utloper: admin.firestore.Timestamp.fromDate(utloper),
            kampanjekode: kode,
            sist_oppdatert: admin.firestore.FieldValue.serverTimestamp()
        }
    }, { merge: true });

    return json(200, { type: kampanje.type, dager: kampanje.dager, beskrivelse: kampanje.beskrivelse });
};
