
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

async function checkData() {
    const years = ['year_1', 'year_2', 'year_3', 'year_4'];
    const candidates = ['IT', 'PKKQC2TSQ69LNE5CPBVW', 'CSE', 'ECE', 'MECHANICAL'];

    for (const year of years) {
        console.log(`\n=== Checking ${year} ===`);
        for (const cand of candidates) {
            const path = `classrepresentative/${year}/department_${cand}`;
            try {
                const snap = await getDocs(collection(db, 'classrepresentative', year, `department_${cand}`));
                if (!snap.empty) {
                    console.log(`[FOUND] Path: ${path} (Count: ${snap.size})`);
                    snap.docs.forEach(d => {
                        const data = d.data();
                        console.log(`  ID: ${d.id}, active: ${data.active}, activeRep: ${data.activeRep}, isActive: ${data.isActive}, name: ${data.name}, deptId: ${data.departmentId}`);
                    });
                }
            } catch (e) {
                console.log(`[ERROR] Path: ${path} - ${e.message}`);
            }
        }
    }
}

checkData().then(() => {
    console.log("\n--- DONE ---");
    process.exit(0);
}).catch(err => {
    console.error(err);
    process.exit(1);
});
