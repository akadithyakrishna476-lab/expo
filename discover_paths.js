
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

async function discoverSubcollections() {
    const years = ['year_1', 'year_2', 'year_3', 'year_4'];

    for (const year of years) {
        console.log(`\n=== Year: ${year} ===`);
        // Attempt to list all documents in the year bucket to see what subcollections might be there
        // In Firestore Web SDK, we can't list subcollections easily, so we query the parent document if it exists.
        // However, the structure is collection(classrepresentative) -> doc(year_X) -> collection(department_Y).
        // Let's try to query ALL documents in the year's sub-sub-collections using collectionGroup if possible, 
        // or just brute force some more variations.

        // Let's try to see if 'year_X' document has any data or if we can find anything in it.
        // Since we can't "list collections", let's try a collectionGroup query on 'department_IT' or similar
        // but that's not what we need. 

        // Let's try to check common spelling variations and case sensitivity.
        const depts = ['IT', 'it', 'Information Technology', 'information technology', 'CSE', 'cse', 'Computer Science', 'PKKQC2TSQ69LNE5CPBVW'];

        for (const d of depts) {
            const paths = [
                `department_${d}`,
                `Department_${d}`,
                d
            ];

            for (const p of paths) {
                try {
                    const snap = await getDocs(collection(db, 'classrepresentative', year, p));
                    if (!snap.empty) {
                        console.log(`[FOUND] Path: classrepresentative/${year}/${p} (Count: ${snap.size})`);
                        snap.docs.slice(0, 1).forEach(doc => {
                            console.log(`  Sample: ${doc.id} -> active:${doc.data().active}, activeRep:${doc.data().activeRep}, deptId:${doc.data().departmentId}`);
                        });
                    }
                } catch (e) { }
            }
        }
    }
}

discoverSubcollections().then(() => {
    console.log("\n--- DISCOVERY DONE ---");
    process.exit(0);
}).catch(err => {
    console.error(err);
    process.exit(1);
});
