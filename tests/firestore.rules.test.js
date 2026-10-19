// Kjør: npm run test:rules   (krever Java på PATH)
const { test, before, after, beforeEach } = require('node:test');
const { readFileSync } = require('node:fs');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, increment } = require('firebase/firestore');

let env;
before(async () => {
    env = await initializeTestEnvironment({
        projectId: 'glosemester-test',
        firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 }
    });
});
after(() => env.cleanup());
beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'users/admin1'), { rolle: 'admin', email: 'a@x.no' });
        await setDoc(doc(db, 'users/lærer1'), { rolle: 'laerer', abonnement: { status: 'free' }, proverOpprettet: 0 });
        await setDoc(doc(db, 'prover/ABC123'), { opprettet_av: 'lærer1', tittel: 'T', antall_gjennomforinger: 0 });
        await setDoc(doc(db, 'prover/ANNEN'), { opprettet_av: 'lærer2', tittel: 'U', antall_gjennomforinger: 0 });
        await setDoc(doc(db, 'resultater/r1'), { prove_id: 'ABC123', prove_eier: 'lærer1', elev_id: 'e1', poengsum: 5, maks_poeng: 10 });
        await setDoc(doc(db, 'resultater/r2'), { prove_id: 'ANNEN', prove_eier: 'lærer2', elev_id: 'e2', poengsum: 5, maks_poeng: 10 });
    });
});

const as = uid => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

// ---------- users ----------
test('users: bruker kan IKKE gjøre seg selv til admin', () =>
    assertFails(updateDoc(doc(as('lærer1'), 'users/lærer1'), { rolle: 'admin' })));
test('users: bruker kan IKKE sette abonnement via dotted path', () =>
    assertFails(updateDoc(doc(as('lærer1'), 'users/lærer1'), { 'abonnement.type': 'skolepakke' })));
test('users: bruker kan IKKE sette subscription', () =>
    assertFails(updateDoc(doc(as('lærer1'), 'users/lærer1'), { 'subscription.status': 'premium' })));
test('users: bruker kan oppdatere vanlige felter', () =>
    assertSucceeds(updateDoc(doc(as('lærer1'), 'users/lærer1'), { proverOpprettet: 1, personvernGodtatt: true })));
test('users: ny bruker kan opprettes som lærer/free (som auth.js)', () =>
    assertSucceeds(setDoc(doc(as('ny1'), 'users/ny1'), {
        email: 'n@x.no', navn: 'N', rolle: 'laerer', kilde: 'google',
        abonnement: { status: 'free', start_dato: new Date() }, personvernGodtatt: false })));
test('users: ny bruker kan IKKE opprettes som admin', () =>
    assertFails(setDoc(doc(as('ny1'), 'users/ny1'), { rolle: 'admin' })));
test('users: ny bruker kan IKKE opprettes med premium', () =>
    assertFails(setDoc(doc(as('ny1'), 'users/ny1'), { rolle: 'laerer', abonnement: { type: 'premium', status: 'active' } })));
test('users: annen bruker kan ikke lese', () =>
    assertFails(getDoc(doc(as('lærer2'), 'users/lærer1'))));
test('users: admin kan sette abonnement', () =>
    assertSucceeds(updateDoc(doc(as('admin1'), 'users/lærer1'), { 'abonnement.type': 'premium' })));
test('users: bruker kan slette eget dokument (GDPR)', () =>
    assertSucceeds(deleteDoc(doc(as('lærer1'), 'users/lærer1'))));

// ---------- prover ----------
test('prover: anonym kan hente enkeltprøve med kode', () =>
    assertSucceeds(getDoc(doc(anon(), 'prover/ABC123'))));
test('prover: anonym kan IKKE liste prøver', () =>
    assertFails(getDocs(collection(anon(), 'prover'))));
test('prover: lærer kan liste egne (som saved-tests.js)', () =>
    assertSucceeds(getDocs(query(collection(as('lærer1'), 'prover'), where('opprettet_av', '==', 'lærer1')))));
test('prover: lærer kan IKKE liste andres', () =>
    assertFails(getDocs(query(collection(as('lærer1'), 'prover'), where('opprettet_av', '==', 'lærer2')))));
test('prover: lærer kan opprette egen', () =>
    assertSucceeds(addDoc(collection(as('lærer1'), 'prover'), { opprettet_av: 'lærer1', tittel: 'ny' })));
test('prover: kan IKKE opprette på andres vegne', () =>
    assertFails(addDoc(collection(as('lærer1'), 'prover'), { opprettet_av: 'lærer2' })));
test('prover: anonym elev kan øke teller med 1', () =>
    assertSucceeds(updateDoc(doc(anon(), 'prover/ABC123'), { antall_gjennomforinger: increment(1) })));
test('prover: anonym kan IKKE øke med 5', () =>
    assertFails(updateDoc(doc(anon(), 'prover/ABC123'), { antall_gjennomforinger: 5 })));
test('prover: anonym kan IKKE endre tittel', () =>
    assertFails(updateDoc(doc(anon(), 'prover/ABC123'), { tittel: 'hacket' })));
test('prover: eier kan slette egen', () =>
    assertSucceeds(deleteDoc(doc(as('lærer1'), 'prover/ABC123'))));
test('prover: annen lærer kan IKKE slette', () =>
    assertFails(deleteDoc(doc(as('lærer2'), 'prover/ABC123'))));

// ---------- resultater ----------
const res = { prove_id: 'ABC123', prove_eier: 'lærer1', elev_id: 'x', poengsum: 3, maks_poeng: 10 };
test('resultater: anonym elev kan opprette gyldig', () =>
    assertSucceeds(addDoc(collection(anon(), 'resultater'), res)));
test('resultater: poengsum > maks avvises', () =>
    assertFails(addDoc(collection(anon(), 'resultater'), { ...res, poengsum: 11 })));
test('resultater: mangler felt avvises', () =>
    assertFails(addDoc(collection(anon(), 'resultater'), { prove_id: 'ABC123' })));
test('resultater: eier kan lese egne (prove_id + prove_eier, som saved-tests.js)', () =>
    assertSucceeds(getDocs(query(collection(as('lærer1'), 'resultater'),
        where('prove_id', '==', 'ABC123'), where('prove_eier', '==', 'lærer1')))));
test('resultater: eier kan lese via prove_eier (som teacher-analytics)', () =>
    assertSucceeds(getDocs(query(collection(as('lærer1'), 'resultater'), where('prove_eier', '==', 'lærer1')))));
test('resultater: kan IKKE lese andres', () =>
    assertFails(getDocs(query(collection(as('lærer1'), 'resultater'), where('prove_eier', '==', 'lærer2')))));
test('resultater: ulåst spørring på prove_id alene avvises', () =>
    assertFails(getDocs(query(collection(as('lærer1'), 'resultater'), where('prove_id', '==', 'ABC123')))));
test('resultater: anonym kan IKKE lese', () =>
    assertFails(getDoc(doc(anon(), 'resultater/r1'))));
test('resultater: elev kan lese egne via elev_id (GDPR)', () =>
    assertSucceeds(getDocs(query(collection(as('e1'), 'resultater'), where('elev_id', '==', 'e1')))));

// ---------- orders / school_inquiries ----------
test('orders: klient kan IKKE opprette', () =>
    assertFails(addDoc(collection(as('lærer1'), 'orders'), { userId: 'lærer1' })));
test('school_inquiries: klient kan IKKE opprette', () =>
    assertFails(addDoc(collection(anon(), 'school_inquiries'), { schoolName: 'x' })));
