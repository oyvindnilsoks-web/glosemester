// Gjør en eksisterende bruker (som har logget inn minst én gang) til admin.
// Rolle kan ikke settes fra klienten (se firestore.rules), så dette kjøres lokalt med Admin SDK.
//
//   GOOGLE_APPLICATION_CREDENTIALS=/sti/til/service-account.json \
//     node scripts/set-admin.js oyvind.nilsoks@gmail.com
const admin = require('firebase-admin');

const email = process.argv[2];
if (!email) {
    console.error('Bruk: node scripts/set-admin.js <e-post>');
    process.exit(1);
}

admin.initializeApp({ credential: admin.credential.applicationDefault() });

(async () => {
    const user = await admin.auth().getUserByEmail(email);
    await admin.firestore().collection('users').doc(user.uid).set({
        email,
        rolle: 'admin',
        abonnement: { type: 'skolepakke', status: 'active', kampanjekode: 'ADMIN' }
    }, { merge: true });
    console.log(`✅ ${email} (uid ${user.uid}) er nå admin.`);
})().catch(e => { console.error('Feil:', e.message); process.exit(1); });
