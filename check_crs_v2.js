
import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase/firebaseConfig';

async function checkYear34() {
    const years = ['year_1', 'year_2', 'year_3', 'year_4'];

    for (const year of years) {
        console.log(`\n=== Checking ${year} ===`);
        // Attempt to discover subcollections by looking at some known keys or searching if possible
        // Since we can't list subcollections in the web SDK easily, let's try some likely candidates
        const candidates = ['IT', 'PKKQC2TSQ69LNE5CPBVW', 'CSE', 'ECE'];

        for (const cand of candidates) {
            const path = `classrepresentative/${year}/department_${cand}`;
            try {
                const snap = await getDocs(collection(db, 'classrepresentative', year, `department_${cand}`));
                if (!snap.empty) {
                    console.log(`[FOUND] Path: ${path} (Count: ${snap.size})`);
                    snap.docs.forEach(d => {
                        console.log(`  ID: ${d.id}, Data:`, d.data());
                    });
                } else {
                    // console.log(`[EMPTY] Path: ${path}`);
                }
            } catch (e) {
                console.log(`[ERROR] Path: ${path} - ${e.message}`);
            }
        }
    }
}

checkYear34().then(() => process.exit(0)).catch(err => {
    console.error(err);
    process.exit(1);
});
