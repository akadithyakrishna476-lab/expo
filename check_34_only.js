
const { initializeApp } = require('firebase/app');
const { getFirestore, collection, getDocs } = require('firebase/firestore');

const firebaseConfig = {
    apiKey: "AIzaSyCKoNwrLYHw0rF2CaTVfWRXmI3eE3jsIGk",
    authDomain: "classconnect-965ab.firebaseapp.com",
    databaseURL: "https://classconnect-965ab-default-rtdb.firebaseio.com",
    projectId: "classconnect-965ab",
    storageBucket: "classconnect-965ab.firebasestorage.app",
    messagingSenderId: "574222108184",
    appId: "1:574222108184:web:980248228ea3f08f77a56d",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function findMissing() {
    const years = ['year_3', 'year_4'];
    // Let's check the most common codes and also look for any data in the year documents themselves
    const candidates = ['IT', 'CSE', 'ECE', 'MECHANICAL', 'EEE', 'CIVIL', 'AIDS', 'PKKQC2TSQ69LNE5CPBVW'];

    for (const year of years) {
        console.log(`\n--- ${year} ---`);
        for (const cand of candidates) {
            const paths = [`department_${cand}`, cand];
            for (const p of paths) {
                try {
                    const snap = await getDocs(collection(db, 'classrepresentative', year, p));
                    if (!snap.empty) {
                        console.log(`[MATCH] classrepresentative/${year}/${p} (${snap.size} docs)`);
                        const data = snap.docs[0].data();
                        console.log(`  Sample: active=${data.active}, activeRep=${data.activeRep}, isActive=${data.isActive}, name=${data.name}`);
                    }
                } catch (e) { }
            }
        }
    }
}

findMissing().then(() => {
    console.log("\nFINISH");
    process.exit(0);
}).catch(err => {
    console.error(err);
    process.exit(1);
});
