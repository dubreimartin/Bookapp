import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const APP_VERSION = '1.18.0';
const DB_NAME = 'lectures-carnet';
const STORE = 'books';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function getBooks() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result.sort((a,b) => (b.updated_at || '').localeCompare(a.updated_at || '')));
    request.onerror = () => reject(request.error);
  });
}
async function putBook(book) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(book);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
async function removeBook(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
async function replaceBooks(books) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.clear();
    books.forEach(book => store.put(book));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}


const knownCoverOverrides = {
  // Couvertures des éditions françaises J'ai lu de la série La femme de ménage.
  "9782290430767": "https://media.rueducommerce.fr/r500/mktp/product/productImage/8/154/50e039aa21f24e5188806e7a70ebf808.webp",
  "9782290430774": "https://cdn.auchan.fr/media/b0219be0-99a2-4333-a1ad-08d79ec22e92_2048x2048/B2CD/",
  "9782290415634": "https://cdn.auchan.fr/media/674dc8f9-b0a6-4948-a8f0-544b20bf6941_2048x2048/B2CD/"
};

function coverForIsbn(isbn) {
  return isbn ? (knownCoverOverrides[isbn] || 'https://covers.openlibrary.org/b/isbn/' + isbn + '-L.jpg?default=false') : '';
}

function BookCover({ book }) {
  const firstCover = book.cover_url || knownCoverOverrides[book.isbn] ||
    (book.isbn ? 'https://covers.openlibrary.org/b/isbn/' + book.isbn + '-L.jpg' : '');
  const [src, setSrc] = useState(firstCover);
  const [fallbacks, setFallbacks] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSrc(book.cover_url || knownCoverOverrides[book.isbn] ||
      (book.isbn ? 'https://covers.openlibrary.org/b/isbn/' + book.isbn + '-L.jpg' : ''));
    setFallbacks([]);
    setFailed(false);
    async function findAlternatives() {
      const candidates = [];
      const queries = [];
      if (book.isbn) queries.push('isbn:' + book.isbn);
      if (book.title) queries.push('intitle:' + book.title + (book.author ? '+inauthor:' + book.author : ''));
      for (const query of queries) {
        try {
          const response = await fetch('https://www.googleapis.com/books/v1/volumes?q=' + encodeURIComponent(query) + '&maxResults=10');
          if (!response.ok) continue;
          const data = await response.json();
          const wanted = (book.title || '').toLocaleLowerCase('fr').replace(/[^a-z0-9]/g, '');
          const match = (data.items || []).find(item => {
            const info = item.volumeInfo || {};
            const title = (info.title || '').toLocaleLowerCase('fr').replace(/[^a-z0-9]/g, '');
            const isbnMatch = (info.industryIdentifiers || []).some(id => id.identifier?.replace(/[^0-9X]/gi, '') === book.isbn);
            const titleMatches = wanted.length > 5 && (title.includes(wanted.slice(0, 12)) || wanted.includes(title.slice(0, 12)));
            return Boolean(info.imageLinks) && (isbnMatch || titleMatches);
          });
          const links = match?.volumeInfo?.imageLinks;
          const image = links?.extraLarge || links?.large || links?.medium || links?.thumbnail || links?.smallThumbnail;
          if (image) candidates.push(image.replace(/^http:/, 'https:').replace('&edge=curl', ''));
        } catch (error) { /* source indisponible */ }
      }
      try {
        const query = book.isbn ? 'isbn=' + encodeURIComponent(book.isbn) : 'title=' + encodeURIComponent(book.title || '');
        const response = await fetch('https://openlibrary.org/search.json?' + query + '&fields=cover_i,title&limit=5');
        if (response.ok) {
          const data = await response.json();
          const id = data.docs?.find(doc => doc.cover_i)?.cover_i;
          if (id) candidates.push('https://covers.openlibrary.org/b/id/' + id + '-L.jpg');
        }
      } catch (error) { /* source indisponible */ }
      if (!cancelled) {
        const unique = [...new Set(candidates.filter(Boolean))];
        setFallbacks(failed ? unique.slice(1) : unique);
        if (failed && unique.length) setSrc(unique[0]);
      }
    }
    findAlternatives();
    return () => { cancelled = true; };
  }, [book.id, book.title, book.author, book.cover_url, book.isbn]);

  useEffect(() => {
    if (failed && fallbacks.length) {
      setSrc(fallbacks[0]);
      setFallbacks(list => list.slice(1));
      setFailed(false);
    }
  }, [failed, fallbacks]);

  function handleError() {
    if (fallbacks.length) {
      setSrc(fallbacks[0]);
      setFallbacks(list => list.slice(1));
      setFailed(false);
    } else {
      setSrc('');
      setFailed(true);
    }
  }

  return <div className="cover">{src
    ? <img src={src} alt={'Couverture de ' + (book.title || 'livre')} onError={handleError}/>
    : <div className="cover-placeholder" aria-label={'Couverture à choisir pour ' + (book.title || 'livre')}><span>{(book.title || 'B').slice(0,1).toUpperCase()}</span><small>{book.title || 'BOOK'}</small></div>}
  </div>;
}

function missingBookInfo(book) {
  return !book.author?.trim() || !book.isbn?.trim() || !(Number(book.pages) > 0) || !book.genre?.trim();
}
const metadata2025 = {
  "La femme de ménage": {
    "pages": 416,
    "isbn": "9782290430767"
  },
  "Les Secrets de la femme de ménage": {
    "pages": 416,
    "isbn": "9782290430774"
  },
  "La Femme de ménage voit tout": {
    "pages": 448,
    "isbn": "9782290415634"
  },
  "Mamie Luger": {
    "pages": 384,
    "isbn": "9782253241485"
  },
  "Eragon": {
    "pages": 698,
    "isbn": "9791036313691"
  },
  "The Eldest": {
    "pages": 816,
    "isbn": "9791036313714"
  },
  "The Fork, the Witch, and the Worm": {
    "pages": 320,
    "isbn": "9791036333163"
  },
  "Murtagh": {
    "pages": 732,
    "isbn": "9791036362842"
  },
  "Because of Miss Bridgerton": {
    "pages": 384,
    "isbn": "9780062388148"
  },
  "First Comes Scandal": {
    "pages": 384,
    "isbn": "9780062956163"
  },
  "Couper la douleur": {
    "pages": 224,
    "isbn": "9782501180351"
  },
  "The Viscount Who Loved Me": {
    "pages": 480,
    "isbn": "9780063139503"
  },
  "To Sir Phillip, With Love": {
    "pages": 432,
    "isbn": "9780063140639"
  },
  "When He Was Wicked": {
    "pages": 448,
    "isbn": "9780063140646"
  },
  "Romancing Mister Bridgerton": {
    "pages": 496,
    "isbn": "9780063372122"
  },
  "La Boîte à magie": {
    "pages": 652,
    "isbn": "9782330165475"
  },
  "Le Culte": {
    "pages": 805,
    "isbn": "9782330203313"
  },
  "Mirage": {
    "pages": 632,
    "isbn": "9782330206475"
  },
  "Éclore": {
    "pages": 296,
    "isbn": "9782203243897"
  },
  "Alyte": {
    "pages": 304,
    "isbn": "9782383871026"
  },
  "Pink Diary — Tome 1": {
    "pages": 190,
    "isbn": "9782756000688"
  },
  "The Girl with the Make-Believe Husband": {
    "pages": 304,
    "isbn": "9780063253926"
  },
  "The Other Miss Bridgerton": {
    "pages": 384,
    "isbn": "9780062388209"
  },
  "The Duke and I": {
    "pages": 408,
    "isbn": "9780062353597"
  },
  "An Offer from a Gentleman": {
    "pages": 480,
    "isbn": "9780063484948"
  },
  "It's in His Kiss": {
    "pages": 448,
    "isbn": "9780063141292"
  },
  "On the Way to the Wedding": {
    "pages": 384,
    "isbn": "9780062353818"
  },
  "Cyanure": {
    "pages": 160,
    "isbn": "9782330008130"
  },
  "Le Festin nu": {
    "pages": 266,
    "isbn": "9782070702084"
  },
  "Queen Charlotte": {
    "pages": 377,
    "isbn": "9782290388334"
  },
  "Pink Diary — Tome 2": {
    "pages": 190,
    "isbn": "9782756002385"
  },
  "Pink Diary — Tome 3": {
    "pages": 190,
    "isbn": "9782756003337"
  },
  "Le Guerrier sans âme": {
    "pages": 72,
    "isbn": "9782954483863"
  },
  "Pink Diary — Tome 4": {
    "pages": 194,
    "isbn": "9782756006154"
  },
  "Pink Diary — Tome 5": {
    "pages": 192,
    "isbn": "9782756006161"
  },
  "Pink Diary — Tome 6": {
    "pages": 192,
    "isbn": "9782756006178"
  },
  "Pink Diary — Tome 7": {
    "pages": 192,
    "isbn": "9782756008691"
  },
  "Pink Diary — Tome 8": {
    "pages": 190,
    "isbn": "9782756008707"
  },
  "Mémoires sauvages": {
    "pages": 312,
    "isbn": "9782844970312"
  }
};
const metadata2026 = {
  "La collision": {
    "isbn": "9782073101228"
  },
  "A Closed and Common Orbit": {
    "isbn": "9791036001260"
  },
  "Douleurs fantômes": {
    "isbn": "9782226461292"
  },
  "Les gens heureux lisent et boivent du café": {
    "isbn": "9782266300872"
  },
  "The Cruel Prince": {
    "isbn": "9781471407277"
  },
  "The Queen of Nothing": {
    "isbn": "9781471407581"
  },
  "A Court of Thorns and Roses": {
    "isbn": "9781635575569"
  },
  "A Court of Frost and Starlight": {
    "isbn": "9781635575613"
  },
  "A Court of Silver Flames": {
    "isbn": "9781635577990"
  },
  "A Court of Splintered Harmony": {
    "isbn": "9781037200076"
  },
  "Le Château de Hurle": {
    "isbn": "9782376971290"
  },
  "Les lendemains": {
    "isbn": "9782253079903"
  },
  "Je revenais des autres": {
    "isbn": "9782253936138"
  },
  "Tout le bleu du ciel": {
    "isbn": "9782253915638"
  },
  "Sentir et savoir": {
    "isbn": "9782738154606"
  },
  "Impénétrable": {
    "isbn": "9782808210805"
  },
  "Moi en double": {
    "isbn": "9782413002000"
  },
  "Fourth Wing": {
    "isbn": "9782755681444"
  },
  "Onyx Storm": {
    "isbn": "9791042905231"
  },
  "The Wicked King": {
    "isbn": "9780316310321"
  },
  "A Court of Mist and Fury": {
    "isbn": "9781635575583"
  },
  "A Court of Wings and Ruin": {
    "isbn": "9781635575606"
  },
  "Beasts of the Briar — Tome 1": {
    "isbn": "9782385791193"
  },
  "Beasts of the Briar — Tome 2": {
    "isbn": "9782385791438"
  },
  "Beasts of the Briar — Tome 3": {
    "isbn": "9782385791667"
  },
  "Beasts of the Briar — Tome 4": {
    "isbn": "9782385792176"
  },
  "La doublure": {
    "isbn": "9782253244585"
  },
  "Iron Flame": {
    "isbn": "9782755671483"
  }
};

const seriesMetadata = {
  "La femme de ménage": {
    "series": "La femme de ménage",
    "volume": "1"
  },
  "Les Secrets de la femme de ménage": {
    "series": "La femme de ménage",
    "volume": "2"
  },
  "La Femme de ménage voit tout": {
    "series": "La femme de ménage",
    "volume": "3"
  },
  "Eragon": {
    "series": "L'Héritage",
    "volume": "1"
  },
  "The Eldest": {
    "series": "L'Héritage",
    "volume": "2"
  },
  "Brisingr": {
    "series": "L'Héritage",
    "volume": "3"
  },
  "Inheritance": {
    "series": "L'Héritage",
    "volume": "4"
  },
  "The Fork, the Witch, and the Worm": {
    "series": "L'Héritage — histoires annexes",
    "volume": "1"
  },
  "Murtagh": {
    "series": "L'Héritage",
    "volume": "5"
  },
  "Because of Miss Bridgerton": {
    "series": "A Bridgerton Prequel",
    "volume": "1"
  },
  "The Girl with the Make-Believe Husband": {
    "series": "A Bridgerton Prequel",
    "volume": "2"
  },
  "The Other Miss Bridgerton": {
    "series": "A Bridgerton Prequel",
    "volume": "3"
  },
  "First Comes Scandal": {
    "series": "A Bridgerton Prequel",
    "volume": "4"
  },
  "The Duke and I": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "1"
  },
  "The Viscount Who Loved Me": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "2"
  },
  "An Offer from a Gentleman": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "3"
  },
  "Romancing Mister Bridgerton": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "4"
  },
  "To Sir Phillip, With Love": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "5"
  },
  "When He Was Wicked": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "6"
  },
  "It's in His Kiss": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "7"
  },
  "On the Way to the Wedding": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "8"
  },
  "Queen Charlotte": {
    "series": "Les Chroniques de Bridgerton",
    "volume": "Hors-série"
  },
  "La Boîte à magie": {
    "series": "Mina Dabiri et Vincent Walder",
    "volume": "1"
  },
  "Le Culte": {
    "series": "Mina Dabiri et Vincent Walder",
    "volume": "2"
  },
  "Mirage": {
    "series": "Mina Dabiri et Vincent Walder",
    "volume": "3"
  },
  "Pink Diary — Tome 1": {
    "series": "Pink Diary",
    "volume": "1"
  },
  "Pink Diary — Tome 2": {
    "series": "Pink Diary",
    "volume": "2"
  },
  "Pink Diary — Tome 3": {
    "series": "Pink Diary",
    "volume": "3"
  },
  "Pink Diary — Tome 4": {
    "series": "Pink Diary",
    "volume": "4"
  },
  "Pink Diary — Tome 5": {
    "series": "Pink Diary",
    "volume": "5"
  },
  "Pink Diary — Tome 6": {
    "series": "Pink Diary",
    "volume": "6"
  },
  "Pink Diary — Tome 7": {
    "series": "Pink Diary",
    "volume": "7"
  },
  "Pink Diary — Tome 8": {
    "series": "Pink Diary",
    "volume": "8"
  },
  "L'Espace d'un an": {
    "series": "Les Voyageurs (Wayfarers)",
    "volume": "1"
  },
  "A Closed and Common Orbit": {
    "series": "Les Voyageurs (Wayfarers)",
    "volume": "2"
  },
  "Fourth Wing": {
    "series": "The Empyrean",
    "volume": "1"
  },
  "Iron Flame": {
    "series": "The Empyrean",
    "volume": "2"
  },
  "Onyx Storm": {
    "series": "The Empyrean",
    "volume": "3"
  },
  "The Cruel Prince": {
    "series": "The Folk of the Air",
    "volume": "1"
  },
  "The Wicked King": {
    "series": "The Folk of the Air",
    "volume": "2"
  },
  "The Queen of Nothing": {
    "series": "The Folk of the Air",
    "volume": "3"
  },
  "A Court of Thorns and Roses": {
    "series": "ACOTAR",
    "volume": "1"
  },
  "A Court of Mist and Fury": {
    "series": "ACOTAR",
    "volume": "2"
  },
  "A Court of Wings and Ruin": {
    "series": "ACOTAR",
    "volume": "3"
  },
  "A Court of Frost and Starlight": {
    "series": "ACOTAR",
    "volume": "3.1"
  },
  "A Court of Silver Flames": {
    "series": "ACOTAR",
    "volume": "4"
  },
  "Beasts of the Briar — Tome 1": {
    "series": "Beasts of the Briar",
    "volume": "1"
  },
  "Beasts of the Briar — Tome 2": {
    "series": "Beasts of the Briar",
    "volume": "2"
  },
  "Beasts of the Briar — Tome 3": {
    "series": "Beasts of the Briar",
    "volume": "3"
  },
  "Beasts of the Briar — Tome 4": {
    "series": "Beasts of the Briar",
    "volume": "4"
  },
  "Beasts of the Briar — Tome 5": {
    "series": "Beasts of the Briar",
    "volume": "5"
  },
  "Beasts of the Briar — Tome 6": {
    "series": "Beasts of the Briar",
    "volume": "6"
  },
  "Beasts of the Briar — Tome 7": {
    "series": "Beasts of the Briar",
    "volume": "7"
  },
  "Mémoires d'outre-monde": {
    "series": "Trilogie Narcisse",
    "volume": "1"
  },
  "Terra Nullius": {
    "series": "Trilogie Narcisse",
    "volume": "2"
  },
  "Vents contraires": {
    "series": "Trilogie Narcisse",
    "volume": "3"
  }
};

const initialBooks = [
  ["La collision","Paul Gasnier",176,"Littérature française","lu","2025-12-01","2026-01-15"],
  ["Tout le bleu du ciel","Mélissa Da Costa",840,"Littérature française","lu","2026-01-01","2026-01-15"],
  ["The Silent Feminine Power","Lana Cressel",41,"Développement personnel","lu","2026-01-01","2026-01-15"],
  ["5 leçons sur la psychanalyse","Sigmund Freud",100,"Psychologie","lu","2026-01-01","2026-01-15"],
  ["L'Espace d'un an","Becky Chambers",432,"Science-fiction","lu","2026-02-01","2026-02-15"],
  ["Impénétrable","Alix Garin",304,"Roman graphique","lu","2026-02-01","2026-02-15"],
  ["A Closed and Common Orbit","Becky Chambers",384,"Science-fiction","lu","2026-02-01","2026-02-15"],
  ["Moi en double","Audrey Lainé et Navie",144,"Roman graphique","lu","2026-02-01","2026-02-15"],
  ["Les lendemains","Mélissa Da Costa",384,"Littérature française","lu","2026-02-01","2026-03-15"],
  ["Je revenais des autres","Mélissa Da Costa",696,"Littérature française","lu","2026-03-01","2026-03-15"],
  ["La doublure","Mélissa Da Costa",698,"Littérature française","lu","2026-03-01","2026-03-15"],
  ["Sentir et savoir","Antonio R. Damasio",240,"Essai","abandonne","2026-03-01",""],
  ["Douleurs fantômes","Mélissa Da Costa",448,"Littérature française","lu","2026-03-01","2026-03-15"],
  ["Fourth Wing","Rebecca Yarros",992,"Romantasy","lu","2026-04-01","2026-04-15"],
  ["Iron Flame","Rebecca Yarros",720,"Romantasy","lu","2026-04-01","2026-04-15"],
  ["Onyx Storm","Rebecca Yarros",1168,"Romantasy","lu","2026-04-01","2026-04-15"],
  ["Les gens heureux lisent et boivent du café","Agnès Martin-Lugand",186,"Littérature française","lu","2026-05-01","2026-05-15"],
  ["The Cruel Prince","Holly Black",384,"Fantasy","lu","2026-05-01","2026-05-15"],
  ["The Wicked King","Holly Black",368,"Fantasy","lu","2026-05-01","2026-05-15"],
  ["The Queen of Nothing","Holly Black",320,"Fantasy","lu","2026-05-01","2026-05-15"],
  ["Beasts of the Briar — Tome 1","Elizabeth Helen",571,"Romantasy","lu","2026-06-01","2026-06-15"],
  ["Beasts of the Briar — Tome 2","Elizabeth Helen",872,"Romantasy","lu","2026-06-01","2026-06-15"],
  ["Beasts of the Briar — Tome 3","Elizabeth Helen",936,"Romantasy","lu","2026-06-01","2026-06-15"],
  ["Beasts of the Briar — Tome 4","Elizabeth Helen",1179,"Romantasy","lu","2026-06-01","2026-07-15"],
  ["Le Château de Hurle","Diana Wynne Jones",432,"Fantasy","lu","2026-07-01","2026-07-15"],
  ["A Court of Thorns and Roses","Sarah J. Maas",448,"Romantasy","lu","2026-08-01","2026-08-15"],
  ["A Court of Mist and Fury","Sarah J. Maas",656,"Romantasy","lu","2026-08-01","2026-08-15"],
  ["A Court of Wings and Ruin","Sarah J. Maas",736,"Romantasy","lu","2026-08-01","2026-09-15"],
  ["A Court of Frost and Starlight","Sarah J. Maas",272,"Romantasy","abandonne","2026-09-01",""],
  ["A Court of Silver Flames","Sarah J. Maas",784,"Romantasy","lu","2026-09-01","2026-10-15"],
  ["A Court of Splintered Harmony","Sarah J. Maas",352,"Romantasy","lu","2026-10-01","2026-10-15"],
  ["Beasts of the Briar — Tome 5","Elizabeth Helen",705,"Romantasy","lu","2026-10-01","2026-11-15"],
  ["Beasts of the Briar — Tome 6","Elizabeth Helen",479,"Romantasy","lu","2026-11-01","2026-11-15"],
  ["Beasts of the Briar — Tome 7","Elizabeth Helen",510,"Romantasy","en_cours","2026-12-01",""]
].map(([title,author,pages,genre,status,started_on,finished_on],i)=>({
  id:'reading-2026-'+String(i+1).padStart(2,'0'), title, author, pages, genre, status, ...seriesMetadata[title],
  rating:null, started_on, finished_on, isbn:metadata2026[title]?.isbn || '', cover_url:coverForIsbn(metadata2026[title]?.isbn),
  notes:'Ajouté dans BookApp.'
}));


const books2025 = [["La femme de ménage","Freida McFadden","Roman","lu","2025-01-06","2025-01-07","Facile à lire mais pas très intéressant — bon moment mais pas transcendant"],["Les Secrets de la femme de ménage","Freida McFadden","Roman","lu","2025-01-08","2025-01-09","Toujours agréable à lire"],["La Femme de ménage voit tout","Freida McFadden","Roman","lu","2025-01-10","2025-01-11","Trop répétitif"],["Mamie Luger","Benoît Philippon","Roman","lu","2025-02-01","2025-02-23","Génial, suspense, humour, mais scènes de sexe hardcore qui n'apportent rien à l'histoire"],["Eragon","Christopher Paolini","Roman","lu","2025-02-24","2025-03-24","J'adore"],["The Eldest","Christopher Paolini","Roman","lu","2025-03-25","2025-04-25","J'adore"],["Brisingr","Christopher Paolini","Roman","lu","2025-04-26","2025-05-26","J'adore"],["Inheritance","Christopher Paolini","Roman","lu","2025-05-26","2025-06-01","J'adore"],["The Fork, the Witch, and the Worm","Christopher Paolini","Roman","lu","2025-06-01","2025-06-01","J'ai bien aimé"],["Murtagh","Christopher Paolini","Roman","lu","2025-06-01","2025-06-01","Bof"],["Because of Miss Bridgerton","Julia Quinn","Roman","lu","2025-06-01","2025-06-01","Chiant"],["The Girl with the Make-Believe Husband","Julia Quinn","Roman","lu","2025-06-01","2025-06-01","Bof"],["The Other Miss Bridgerton","Julia Quinn","Roman","lu","2025-06-01","2025-06-01","Le meilleur des 4 bouquins"],["First Comes Scandal","Julia Quinn","Roman","lu","2025-06-19","2025-06-23","Bof"],["Couper la douleur","Lisa Dayan","Essai","lu","2025-06-20","2025-06-20","Intéressant"],["The Duke and I","Julia Quinn","Roman","lu","2025-06-24","2025-07-06","Cool ! Ça sauve les Bridgerton à mes yeux"],["The Viscount Who Loved Me","Julia Quinn","Roman","lu","2025-05-06","2025-07-11","J'ai bien aimé ! Cool que ce soit pas comme dans la série et que les personnages soient travaillés"],["An Offer from a Gentleman","Julia Quinn","Roman","lu","2025-07-13","2025-07-19","J'ai trop aimé !!"],["Romancing Mister Bridgerton","Julia Quinn","Roman","lu","2025-07-20","2025-08-06","J'ai adoré !!"],["Le Guerrier sans âme","Orpheelin","BD","lu","2025-07-26","2025-07-26","J'ai adoré"],["To Sir Phillip, With Love","Julia Quinn","Roman","lu","2025-08-06","2025-08-16","Le meilleur des Bridgerton"],["When He Was Wicked","Julia Quinn","Roman","lu","2025-08-17","2025-08-26",""],["It's in His Kiss","Julia Quinn","Roman","lu","2025-08-27","2025-09-02",""],["On the Way to the Wedding","Julia Quinn","Roman","lu","2025-09-03","2025-09-10",""],["Cyanure","Camilla Läckberg","Roman","lu","2025-09-10","2025-09-14","C'était nul"],["La Boîte à magie","Camilla Läckberg & Henrik Fexeus","Roman","lu","2025-10-01","2025-10-01","C'était super génial"],["Le Culte","Camilla Läckberg & Henrik Fexeus","Roman","lu","2025-10-01","2025-10-01","C'était super génial"],["Mirage","Camilla Läckberg & Henrik Fexeus","Roman","lu","2025-10-01","2025-10-01","C'était super génial"],["Mémoires sauvages","Maurice Trogoff","Roman","lu","2025-10-01","2025-10-01","Super génial, livré prêté par Didier, très dépaysant"],["Le Festin nu","William Burroughs","Roman","abandonne","2025-10-01","","Pas fini car trop décousu"],["Queen Charlotte","Julia Quinn","Roman","lu","2025-11-01","2025-11-01","J'ai adoré, le meilleur des Bridgerton à mon goût"],["Éclore","Aude Mermilliod","BD","lu","2025-11-01","2025-11-01","Trop bonne lecture, m'a fait beaucoup de bien"],["Alyte","Jérémie Moreau","BD","lu","2025-11-01","2025-11-01","Trop mignon et beau"],["Pink Diary — Tome 1","Jenny","Manga","lu","2025-12-17","2025-12-17","Ça fait du bien"],["Pink Diary — Tome 2","Jenny","Manga","lu","2025-12-18","2025-12-18","Ça fait du bien"],["Pink Diary — Tome 3","Jenny","Manga","lu","2025-12-01","2025-12-01","Ça fait du bien"],["Pink Diary — Tome 4","Jenny","Manga","lu","2025-12-01","2025-12-01","Ça fait du bien"],["Pink Diary — Tome 5","Jenny","Manga","lu","2025-12-01","2025-12-01","Ça fait du bien"],["Pink Diary — Tome 6","Jenny","Manga","lu","2025-12-01","2025-12-01","Ça fait du bien"],["Pink Diary — Tome 7","Jenny","Manga","lu","2025-12-01","2025-12-01","Ça fait du bien"],["Pink Diary — Tome 8","Jenny","Manga","lu","2025-12-01","2025-12-01","Ça fait du bien"]];
const booksDecember2026 = [
 {id:'reading-2026-bd-01',title:"Mémoires d'outre-monde",author:"Narcisse Pelletier — récit inspiré de son histoire",pages:64,genre:"BD",status:"lu",rating:null,started_on:"2026-12-15",finished_on:"2026-12-15",cover_url:"",isbn:"9782888906360",...seriesMetadata["Mémoires d'outre-monde"],notes:"Tome 1 de la trilogie Narcisse. Date précise non indiquée : lecture située en décembre 2026."},
 {id:'reading-2026-bd-02',title:"Terra Nullius",author:"Narcisse Pelletier — récit inspiré de son histoire",pages:64,genre:"BD",status:"lu",rating:null,started_on:"2026-12-15",finished_on:"2026-12-15",cover_url:"",isbn:"9782888907275",...seriesMetadata["Terra Nullius"],notes:"Tome 2 de la trilogie Narcisse. Date précise non indiquée : lecture située en décembre 2026."},
 {id:'reading-2026-bd-03',title:"Vents contraires",author:"Narcisse Pelletier — récit inspiré de son histoire",pages:72,genre:"BD",status:"lu",rating:null,started_on:"2026-12-15",finished_on:"2026-12-15",cover_url:"",isbn:"9782888908074",...seriesMetadata["Vents contraires"],notes:"Tome 3 de la trilogie Narcisse. Date précise non indiquée : lecture située en décembre 2026."}
];

const historicalBooks = books2025.map(([title,author,genre,status,started_on,finished_on,notes],i)=>({
 id:'reading-2025-'+String(i+1).padStart(2,'0'), title, author, pages:metadata2025[title]?.pages ?? null, isbn:metadata2025[title]?.isbn || '', genre, status, ...seriesMetadata[title],
 rating:null, started_on, finished_on, cover_url:coverForIsbn(metadata2025[title]?.isbn), notes, updated_at:'2025-12-31T12:00:00.000Z'
}));


function genreVisual(genre) {
 const value=(genre||'Non renseigné').trim(), normalized=value.toLocaleLowerCase('fr');
 let hash=0;for(const character of normalized)hash=(hash*31+character.charCodeAt(0))>>>0;
 const hue=Math.round(hash*137.508%360);
 const icon=/manga/.test(normalized)?'✦':/bd|bande dessin|comic/.test(normalized)?'▤':/roman graphique|graphique/.test(normalized)?'▧':/fantasy|fantast|romantasy/.test(normalized)?'✧':/science.?fiction|sf|anticipation/.test(normalized)?'⌁':/policier|thriller|suspense|polar/.test(normalized)?'◈':/poésie|poesie/.test(normalized)?'❋':/essai|philosophie|psychologie|développement/.test(normalized)?'◎':/jeunesse|enfant/.test(normalized)?'✿':/historique|histoire/.test(normalized)?'⌂':'●';
 return {color:`hsl(${hue} 82% 76%)`,icon};
}
function donutGradient(items){
 const total=items.reduce((sum,item)=>sum+item[1],0);if(!total)return 'conic-gradient(#e9e9e4 0% 100%)';
 let cursor=0;const segments=items.map(([genre,count])=>{const start=cursor;cursor+=count/total*100;return `${genreVisual(genre).color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;});
 return `conic-gradient(${segments.join(',')})`;
}

function ShelfSpine({book,height,width,onOpen}){
 const fallback=genreVisual(book.genre).color;
 const [coverColor,setCoverColor]=useState(book.spine_color||fallback);
 useEffect(()=>{
  let active=true;
  if(book.spine_color){setCoverColor(book.spine_color);return ()=>{active=false;};}
  const url=book.cover_url||knownCoverOverrides[book.isbn]||(book.isbn?'https://covers.openlibrary.org/b/isbn/'+book.isbn+'-L.jpg':'');
  if(!url){setCoverColor(fallback);return;}
  const img=new Image();img.crossOrigin='anonymous';
  img.onload=()=>{try{const canvas=document.createElement('canvas');canvas.width=12;canvas.height=12;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,12,12);const data=ctx.getImageData(0,0,12,12).data;let rr=0,gg=0,bb=0,n=0;for(let i=0;i<data.length;i+=4){if(data[i+3]<180)continue;const max=Math.max(data[i],data[i+1],data[i+2]),min=Math.min(data[i],data[i+1],data[i+2]);if(max-min<18&&max<75)continue;rr+=data[i];gg+=data[i+1];bb+=data[i+2];n++;}if(n&&active){const r=Math.round(rr/n),g=Math.round(gg/n),b=Math.round(bb/n);const lift=0.16;setCoverColor('rgb('+Math.round(r+(255-r)*lift)+','+Math.round(g+(255-g)*lift)+','+Math.round(b+(255-b)*lift)+')');}}catch(error){if(active)setCoverColor(fallback);}};
  img.onerror=()=>{if(active)setCoverColor(fallback);};img.src=url;
  return ()=>{active=false;};
 },[book.cover_url,book.isbn,book.genre,book.spine_color,fallback]);
 const title=(book.title||'Sans titre').trim();
 const shortTitle=title.length>24?title.slice(0,23).trimEnd()+'…':title;
 return <button type="button" className="shelf-spine" style={{height:height+'px',width:width+'px',background:coverColor}} onClick={()=>onOpen(book)} title={title+' · '+(book.genre||'Genre non renseigné')+' · '+(book.pages||'?')+' pages'}><span>{shortTitle}</span></button>;
}

function contrastText(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return '#20242b';
  const rgb=hex.slice(1).match(/.{2}/g).map(v=>parseInt(v,16));
  const luminance=rgb.map(v=>{const c=v/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  return luminance>.179?'#20242b':'#ffffff';
}
function readableAccent(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return '#1020bb';
  let rgb=hex.slice(1).match(/.{2}/g).map(v=>parseInt(v,16));
  const lum=values=>values.map(v=>{const c=v/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  while(lum(rgb)>.179) rgb=rgb.map(v=>Math.round(v*.88));
  return '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function BookRow({ book, onOpen }) {
  const genre = (book.genre || 'Non défini').trim();
  const {color:bg, icon} = genreVisual(genre);
  const accent=book.spine_color||'';
  const textAccent=readableAccent(accent);
  const tagText=contrastText(accent);
  return <article className={`book-row ${missingBookInfo(book) ? "book-incomplete" : ""}`} onClick={()=>onOpen(book)}>
    <BookCover book={book}/>
    <div className="book-info" style={accent?{'--book-accent':textAccent}:undefined}><h2>{book.title}</h2><p>{book.author || "Auteur à renseigner"}</p>
      {missingBookInfo(book) && <div className="book-tags"><span className="missing-flag">À compléter</span></div>}
      {book.series && <p className="series-meta">{book.series}{book.volume ? " · Tome "+book.volume : ""}</p>}
      <div className="book-meta"><span className="genre-tag" style={{background:accent||bg,color:accent?tagText:'#20242b',textShadow:'none'}}><i>{icon}</i>{genre}</span><span>{book.pages ? book.pages+' p.' : 'Pages —'}</span>{book.status==='lu'?<span className="read-check" aria-label="Lu" title="Lu">✓ <b>Lu</b></span>:<span className="book-status">{book.status==='en_cours'?'En cours':book.status==='abandonne'?'Abandonné':'À lire'}</span>}</div>
    </div><div className="book-side">{book.rating ? <span className="rating">★ {book.rating}/5</span> : <span className="chevron">›</span>}</div>
  </article>;
}

const animalHeights = [
  {name:'hamster',emoji:'🐹',height:12},
  {name:'lapin',emoji:'🐇',height:30},
  {name:'renard',emoji:'🦊',height:45},
  {name:'manchot empereur',emoji:'🐧',height:115},
  {name:'kangourou',emoji:'🦘',height:150},
  {name:'autruche',emoji:'🪶',height:230},
  {name:'girafe',emoji:'🦒',height:500}
];
function animalForHeight(cm) {
  return animalHeights.reduce((closest,animal)=>Math.abs(animal.height-cm)<Math.abs(closest.height-cm)?animal:closest,animalHeights[0]);
}

function App() {
  const [books, setBooks] = useState([]);
  const [tab, setTab] = useState('annee');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('tous');
  const [sortMode, setSortMode] = useState('author');
  const [chartSelection, setChartSelection] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyBook());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [appRegistration, setAppRegistration] = useState(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [pageLookupLoading, setPageLookupLoading] = useState(false);
  const [showCoverSources, setShowCoverSources] = useState(false);
  const [viewMode, setViewMode] = useState('list');
  const [showNewGenre, setShowNewGenre] = useState(false);
  const [newGenre, setNewGenre] = useState('');
  const [annualReadingGoal, setAnnualReadingGoal] = useState(()=>{try{return Math.max(10,Math.min(100,Number(localStorage.getItem('bookapp-annual-reading-goal'))||40));}catch{return 40;}});
  const [selectedAchievement, setSelectedAchievement] = useState(null);


  function emptyBook(){ return { id:crypto.randomUUID(), title:'', author:'', series:'', volume:'', isbn:'', pages:'', genre:'', status:'a_lire', rating:'', started_on:'', finished_on:'', cover_url:'', notes:'' }; }
  async function refresh() {
    try {
      let saved = await getBooks();
      const seedBooks = [...initialBooks, ...historicalBooks, ...booksDecember2026];
      const known = new Map(seedBooks.map(book => [book.id, book]));
      if (saved.length === 0) {
        await replaceBooks(seedBooks);
      } else {
        const existingIds = new Set(saved.map(book => book.id));
        for (const seed of seedBooks) {
          const existing = saved.find(book => book.id === seed.id);
          if (!existing) await putBook(seed);
          else await putBook({
            ...seed,
            ...existing,
            // Les données déjà saisies dans l'application sont prioritaires.
            // Le catalogue initial ne sert qu'à compléter les champs manquants.
            series: existing.series || seed.series || '',
            volume: existing.volume || seed.volume || '',
            isbn: existing.isbn || seed.isbn || '',
            pages: existing.pages ?? seed.pages ?? null,
            genre: existing.genre || seed.genre || '',
            cover_url: existing.cover_url || seed.cover_url || '',
            rating: existing.rating ?? seed.rating ?? null,
            notes: existing.notes ?? seed.notes ?? ''
          });
        }
      }
      saved = await getBooks();
      setBooks(saved);
    } catch (error) { setNotice('Le stockage local est indisponible sur ce navigateur.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  // Bloque le zoom tactile dans l'application, sauf sur les graphiques et les étagères.
  useEffect(()=>{
    const allowed=target=>target instanceof Element && !!target.closest('.chart-panel,.shelf-scene');
    const preventOutside=event=>{if(!allowed(event.target))event.preventDefault();};
    const preventMultiTouch=event=>{if(event.touches?.length>1 && !allowed(event.target))event.preventDefault();};
    document.addEventListener('gesturestart',preventOutside,{passive:false,capture:true});
    document.addEventListener('gesturechange',preventOutside,{passive:false,capture:true});
    document.addEventListener('gestureend',preventOutside,{passive:false,capture:true});
    document.addEventListener('touchmove',preventMultiTouch,{passive:false,capture:true});
    return ()=>{document.removeEventListener('gesturestart',preventOutside,true);document.removeEventListener('gesturechange',preventOutside,true);document.removeEventListener('gestureend',preventOutside,true);document.removeEventListener('touchmove',preventMultiTouch,true);};
  },[]);


  // Vérifie la version à chaque ouverture et à chaque retour de connexion.
  useEffect(()=>{
    if(!('serviceWorker' in navigator))return;
    let active=true,registrationRef=null;
    const detect=worker=>{if(worker?.state==='installed'&&navigator.serviceWorker.controller)setUpdateAvailable(true);};
    const check=async()=>{try{const registration=registrationRef||await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);if(!registration)return;registrationRef=registration;await registration.update();if(registration.waiting&&navigator.serviceWorker.controller)setUpdateAvailable(true);}catch(error){}};
    navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js',{scope:import.meta.env.BASE_URL}).then(registration=>{
      if(!active)return;registrationRef=registration;setAppRegistration(registration);
      if(registration.waiting&&navigator.serviceWorker.controller)setUpdateAvailable(true);
      registration.addEventListener('updatefound',()=>{const worker=registration.installing;worker?.addEventListener('statechange',()=>detect(worker));});check();
    }).catch(()=>{});
    const onVisibility=()=>{if(document.visibilityState==='visible')check();};
    window.addEventListener('focus',check);window.addEventListener('online',check);document.addEventListener('visibilitychange',onVisibility);
    return()=>{active=false;window.removeEventListener('focus',check);window.removeEventListener('online',check);document.removeEventListener('visibilitychange',onVisibility);};
  },[]);

  async function updateApp(){
    setCheckingUpdate(true);
    try{
      const registration=appRegistration||await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
      if(!registration)throw new Error('registration');
      await registration.update();
      if(registration.waiting&&navigator.serviceWorker.controller){registration.waiting.postMessage({type:'SKIP_WAITING'});setUpdateAvailable(false);return;}
      if(registration.installing){const worker=registration.installing;worker.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller){worker.postMessage({type:'SKIP_WAITING'});setUpdateAvailable(false);}});return;}
      setUpdateAvailable(false);
    }catch(error){setNotice('Impossible de télécharger la mise à jour. Réessaie lorsque tu seras en ligne.');}
    finally{setCheckingUpdate(false);}
  }

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return;
    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
  }, []);

  async function lookupBookPages() {
    if (!form.title?.trim()) return;
    setPageLookupLoading(true);
    const clean = value => (value || '').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]/g, '');
    const title = clean(form.title);
    const queries = [];
    if (form.isbn) queries.push('isbn:' + form.isbn);
    queries.push('intitle:' + form.title + (form.author ? '+inauthor:' + form.author : ''));
    if (form.series && form.volume) queries.push('intitle:' + form.series + ' tome ' + form.volume + (form.author ? '+inauthor:' + form.author : ''));
    try {
      for (const query of queries) {
        const response = await fetch('https://www.googleapis.com/books/v1/volumes?q=' + encodeURIComponent(query) + '&maxResults=10');
        if (!response.ok) continue;
        const data = await response.json();
        const match = (data.items || []).find(item => {
          const info = item.volumeInfo || {};
          const found = clean(info.title);
          const isbnMatch = (info.industryIdentifiers || []).some(id => id.identifier?.replace(/[^0-9X]/gi, '') === form.isbn);
          const titleMatch = title.length > 4 && (found.includes(title) || title.includes(found));
          const seriesMatch = form.series && clean(info.title).includes(clean(form.series)) && (!form.volume || clean(info.title).includes(clean(form.volume)));
          return Number(info.pageCount) > 0 && (isbnMatch || titleMatch || seriesMatch);
        });
        if (match?.volumeInfo?.pageCount) {
          setForm(current => ({ ...current, pages: String(match.volumeInfo.pageCount) }));
          setNotice('Nombre de pages trouvé dans Google Books : ' + match.volumeInfo.pageCount + ' pages.');
          return;
        }
      }
      const openLibraryQueries = form.isbn
        ? ['isbn=' + encodeURIComponent(form.isbn)]
        : ['title=' + encodeURIComponent(form.title) + (form.author ? '&author=' + encodeURIComponent(form.author) : '')];
      if (form.series && form.volume) openLibraryQueries.push('title=' + encodeURIComponent(form.series + ' tome ' + form.volume) + (form.author ? '&author=' + encodeURIComponent(form.author) : ''));
      for (const params of openLibraryQueries) {
        const response = await fetch('https://openlibrary.org/search.json?' + params + '&fields=title,number_of_pages_median&limit=10');
        if (!response.ok) continue;
        const data = await response.json();
        const match = (data.docs || []).find(doc => {
          const found = clean(doc.title);
          const seriesMatch = form.series && found.includes(clean(form.series)) &&
            (!form.volume || found.includes(clean(form.volume)));
          return Number(doc.number_of_pages_median) > 0 &&
            (found.includes(title) || title.includes(found) || seriesMatch);
        });
        if (match) {
          setForm(current => ({ ...current, pages: String(match.number_of_pages_median) }));
          setNotice('Pagination indicative trouvée dans Open Library : ' + match.number_of_pages_median + ' pages.');
          return;
        }
      }
      setNotice('Aucune pagination fiable trouvée. Tu peux vérifier les éditions avec les liens bibliographiques.');
    } catch (error) {
      setNotice('Recherche bibliographique indisponible pour le moment.');
    } finally {
      setPageLookupLoading(false);
    }
  }

  // Enregistre automatiquement chaque changement du formulaire dans IndexedDB.
  useEffect(() => {
    if (!showForm || !form.title?.trim()) return;
    const timer = window.setTimeout(async () => {
      const payload = {
        ...form,
        pages: form.pages === '' ? null : Number(form.pages),
        rating: form.rating === '' ? null : Number(form.rating),
        id: form.id || editing?.id || crypto.randomUUID(),
        updated_at: new Date().toISOString()
      };
      try {
        setSaving(true);
        await putBook(payload);
        setBooks(await getBooks());
        setNotice('Modifications enregistrées automatiquement sur cet iPhone.');
      } catch (error) {
        setNotice('La sauvegarde automatique a échoué. Garde BookApp ouvert et réessaie.');
      } finally {
        setSaving(false);
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [form, showForm, editing]);

  const filtered = useMemo(() => {
    const result = books.filter(b => {
      const matches = (b.title+' '+b.author+' '+(b.genre||'')+' '+(b.series||'')).toLowerCase().includes(search.toLowerCase());
      return matches && (filter === 'tous' || b.status === filter);
    });
    return result.sort((a, b) => {
      if (sortMode === 'incomplete') return Number(missingBookInfo(b)) - Number(missingBookInfo(a)) || (a.title || '').localeCompare(b.title || '', 'fr');
      if (sortMode === 'complete') return Number(missingBookInfo(a)) - Number(missingBookInfo(b)) || (a.title || '').localeCompare(b.title || '', 'fr');
      if (sortMode === 'author') return (a.author || '').localeCompare(b.author || '', 'fr') || (a.title || '').localeCompare(b.title || '', 'fr');
      return (a.title || '').localeCompare(b.title || '', 'fr');
    });
  }, [books, search, filter, sortMode]);

  const seriesGroups=useMemo(()=>{
    const groups=new Map();
    filtered.forEach(book=>{const label=(book.series||'').trim(),key=label?'series:'+label.toLocaleLowerCase('fr'):'book:'+book.id;if(!groups.has(key))groups.set(key,{key,label,items:[]});groups.get(key).items.push(book);});
    return [...groups.values()];
  },[filtered]);
  const finished = books.filter(b => b.status === 'lu');
  const availableGenres = [...new Set(books.map(book=>(book.genre||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  const readingGroups = useMemo(() => {
    const groups = new Map();
    for (const book of filtered) {
      const date = book.finished_on || book.started_on || '';
      const key = date ? date.slice(0, 7) : 'sans-date';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(book);
    }
    return [...groups.entries()].sort((a,b) => {
      if (a[0] === 'sans-date') return 1;
      if (b[0] === 'sans-date') return -1;
      return b[0].localeCompare(a[0]);
    }).map(([key, items]) => ({
      key,
      label: key === 'sans-date' ? 'Dates non renseignées' : new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(new Date(key+'-15T12:00:00')),
      items
    }));
  }, [filtered]);
  const yearStats = [2025,2026].map(year => {
    const list = finished.filter(book => book.finished_on && Number(book.finished_on.slice(0,4)) === year);
    const pages = list.reduce((sum,book) => sum + Number(book.pages || 0),0);
    return {year,list,pages,heightCm:pages*0.006};
  });
  const monthlyReads = useMemo(() => {
    const groups = new Map();
    finished.filter(book=>book.finished_on).forEach(book=>{
      const key=book.finished_on.slice(0,7);
      if(!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(book);
    });
    return [...groups.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([key,items])=>({
      key,label:new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(new Date(key+'-15T12:00:00')),items
    }));
  },[books]);
  const genreStats = [2025,2026].map(year=>{
    const list=finished.filter(book=>book.finished_on && Number(book.finished_on.slice(0,4))===year);
    const counts={};
    list.forEach(book=>{const genre=(book.genre||'Non renseigné').trim();counts[genre]=(counts[genre]||0)+1;});
    return {year,total:list.length,items:Object.entries(counts).sort((a,b)=>b[1]-a[1])};
  });
  const monthlyChartData=[2025,2026].map(year=>({year,values:Array.from({length:12},(_,month)=>finished.filter(book=>book.finished_on&&Number(book.finished_on.slice(0,4))===year&&Number(book.finished_on.slice(5,7))===month+1).length)}));
  const monthlyChartMax=Math.max(1,...monthlyChartData.flatMap(item=>item.values));
  const shelfBooksByYear=year=>finished.filter(book=>book.finished_on&&Number(book.finished_on.slice(0,4))===year).sort((a,b)=>(a.finished_on||'').localeCompare(b.finished_on||'')||a.title.localeCompare(b.title,'fr'));
  const shelfStats=[2026,2025].map(year=>({year,books:shelfBooksByYear(year)}));
  const readingDelta=yearStats[1].list.length-yearStats[0].list.length;
  const rated = finished.filter(b => b.rating);
  const average = rated.length ? (rated.reduce((sum,b) => sum + Number(b.rating || 0),0) / rated.length).toFixed(1) : '—';
  const currentYear = new Date().getFullYear();
  const yearBooks = finished.filter(book=>book.finished_on && Number(book.finished_on.slice(0,4))===currentYear);
  const totalPagesRead = yearBooks.reduce((sum,book)=>sum+Number(book.pages||0),0);
  const totalPileHeight = totalPagesRead*0.006;
  const genresRead = [...new Set(yearBooks.map(book=>(book.genre||'').trim()).filter(Boolean))];
  const genreCatalogue = [
    ['Roman','📖'],['Manga','🎌'],['BD','💬'],['Romantasy','💖'],['Fantasy','🐉'],['Fantastique','🌙'],
    ['Science-fiction','🚀'],['Dystopie','🏙️'],['Romance','❤️'],['Romance historique','🏰'],['Romance contemporaine','💞'],
    ['Romance paranormale','🦇'],['Thriller','🔍'],['Thriller psychologique','🧠'],['Polar','🕵️'],['Roman policier','🚔'],
    ['Roman noir','🌑'],['Suspense','⏳'],['Horreur','👻'],['Épouvante','🕸️'],['Mystère','🗝️'],
    ['Aventure','🧭'],['Historique','🏛️'],['Biographie','👤'],['Autobiographie','🪞'],['Témoignage','🗣️'],
    ['Essai','💡'],['Documentaire','🌍'],['Développement personnel','🌱'],['Philosophie','🏺'],['Poésie','🪶'],
    ['Théâtre','🎭'],['Conte','🧚'],['Littérature jeunesse','🧸'],['Young adult','🎒'],['New adult','🌟'],
    ['Érotique','🌹'],['Humour','😂'],['Satire','🎪'],['Feel-good','☀️'],['Drame','🎬'],
    ['Classique','🏆'],['Littérature générale','📚'],['Roman graphique','🖼️'],['Webtoon','📱'],
    ['Steampunk','⚙️'],['Space opera','🪐'],['Urban fantasy','🌆'],['Paranormal','🔮'],['Western','🤠'],
    ['Guerre','🎖️'],['Nature writing','🌿'],['Cuisine','🍋'],['Art','🎨'],['Voyage','🧳']
  ];
  const genrePalette = [
    ['Roman','📖','#dbeafe','#1d4ed8'],['Manga','🎌','#fee2e2','#b91c1c'],['BD','💬','#fef3c7','#92400e'],
    ['Romantasy','💖','#fce7f3','#be185d'],['Fantasy','🐉','#dcfce7','#166534'],['Fantastique','🌙','#ede9fe','#6d28d9'],
    ['Science-fiction','🚀','#cffafe','#0e7490'],['Dystopie','🏙️','#e2e8f0','#334155'],['Romance','❤️','#ffe4e6','#be123c'],
    ['Thriller','🔍','#ffedd5','#c2410c'],['Polar','🕵️','#e0e7ff','#3730a3'],['Horreur','👻','#e5e7eb','#374151'],
    ['Aventure','🧭','#d1fae5','#047857'],['Historique','🏛️','#fef3c7','#a16207'],['Biographie','👤','#f1f5f9','#475569'],
    ['Essai','💡','#fef9c3','#854d0e'],['Poésie','🪶','#f3e8ff','#7e22ce'],['Théâtre','🎭','#fae8ff','#a21caf'],
    ['Littérature jeunesse','🧸','#ffedd5','#c2410c'],['Humour','😂','#fef08a','#a16207'],['Feel-good','☀️','#fef3c7','#b45309'],
    ['Drame','🎬','#e0e7ff','#4338ca'],['Classique','🏆','#f1f5f9','#475569'],['Roman graphique','🖼️','#fce7f3','#9d174d'],
    ['Webtoon','📱','#cffafe','#0e7490'],['Steampunk','⚙️','#e7e5e4','#57534e'],['Nature writing','🌿','#dcfce7','#166534'],
    ['Cuisine','🍋','#fef9c3','#a16207'],['Art','🎨','#fce7f3','#be185d'],['Voyage','🧳','#dbeafe','#1d4ed8']
  ];
  function genreBadgeStyle(name) {
    const key=name.toLocaleLowerCase('fr');
    const found=genrePalette.find(([label])=>key===label.toLocaleLowerCase('fr')||key.includes(label.toLocaleLowerCase('fr')));
    if(found) return {emoji:found[1],background:found[2],color:found[3]};
    const catalogue=genreCatalogue.find(([label])=>label.toLocaleLowerCase('fr')===key);
    return {emoji:catalogue?.[1]||'📚',background:'#e0e7ff',color:'#3730a3'};
  }
  const genreBadges = [...new Map([...genreCatalogue,...genresRead.map(genre=>[genre,genreBadgeStyle(genre).emoji])].map(([name,emoji])=>[name.toLocaleLowerCase('fr'),[name,emoji]])).values()];
  const readingMonths = new Set(yearBooks.map(book=>book.finished_on.slice(0,7))).size;
  const pileMilestones = [
    {cm:5,name:'La fourmi',emoji:'🐜'},{cm:20,name:'Le chihuahua',emoji:'🐕'},
    {cm:30,name:'Le chat',emoji:'🐈'},{cm:60,name:'Le renard',emoji:'🦊'},
    {cm:90,name:'Le cygne',emoji:'🦢'},{cm:115,name:'Le manchot empereur',emoji:'🐧'},
    {cm:140,name:'Le flamant rose',emoji:'🦩'},{cm:170,name:'À ta taille',emoji:'🧍'},
    {cm:200,name:'Le kangourou',emoji:'🦘'},{cm:230,name:'L’autruche',emoji:'🪶'},
    {cm:260,name:'Le zèbre',emoji:'🦓'},{cm:290,name:'Le cheval',emoji:'🐎'},
    {cm:320,name:'Le chameau',emoji:'🐫'},{cm:350,name:'L’ours',emoji:'🐻'},
    {cm:380,name:'Le crocodile',emoji:'🐊'},{cm:410,name:'Le dromadaire',emoji:'🐪'},
    {cm:440,name:'Le rhinocéros',emoji:'🦏'},{cm:470,name:'La girafe',emoji:'🦒'},
    {cm:500,name:'L’éléphant',emoji:'🐘'},{cm:530,name:'Le grand arbre',emoji:'🌳'}
  ];
  const readingMilestones = [...new Set([1,5,10,...Array.from({length:Math.max(0,Math.floor((annualReadingGoal-10)/5))},(_,i)=>(i+3)*5),annualReadingGoal])].filter(n=>n<=annualReadingGoal).sort((a,b)=>a-b);
  const achievementSections = [
    {title:'Odyssée de la lecture',icon:'📚',description:'Tes livres terminés cette année',value:yearBooks.length,goal:annualReadingGoal,medals:readingMilestones.map((n,i)=>({name:n===1?'Premier chapitre':n+' livres lus',description:'Terminer '+n+' livre'+(n>1?'s':'' )+' en '+currentYear,emoji:i===0?'📖':i===1?'⭐':i===2?'🌟':'🏅',unlocked:yearBooks.length>=n,progress:Math.min(100,yearBooks.length/n*100)}))},
    {title:'Badges d’objectifs',icon:'📏',description:'La hauteur cumulée de ta pile cette année',value:totalPileHeight,goal:1000,medals:pileMilestones.map(m=>({name:m.name,description:'Atteindre '+m.cm+' cm de livres empilés en '+currentYear,emoji:m.emoji,unlocked:totalPileHeight>=m.cm,progress:Math.min(100,totalPileHeight/m.cm*100)}))},
    {title:'Genres littéraires',icon:'🎭',description:'Un badge par genre exploré cette année',value:genresRead.length,goal:genreBadges.length,medals:genreBadges.map(([genre,emoji])=>({name:genre,description:'Terminer au moins un livre de genre « '+genre+' » en '+currentYear,emoji,unlocked:genresRead.some(g=>g.toLocaleLowerCase('fr')===genre.toLocaleLowerCase('fr'))}))},
    {title:'Régularité',icon:'🗓️',description:'Des rendez-vous avec la lecture tout au long de l’année',value:readingMonths,goal:12,medals:[
      {name:'Nouveau départ',description:'Terminer un livre pendant un mois',emoji:'🌱',unlocked:readingMonths>=1},
      {name:'Rythme de croisière',description:'Lire sur 3 mois différents',emoji:'🚲',unlocked:readingMonths>=3},
      {name:'Lectrice assidue',description:'Lire sur 6 mois différents',emoji:'🌼',unlocked:readingMonths>=6},
      {name:'Toute l’année',description:'Lire au moins un livre chaque mois',emoji:'🏆',unlocked:readingMonths>=12}
    ]},
    {title:'Défis spéciaux',icon:'✨',description:'Quelques surprises à découvrir',value:0,goal:6,medals:[
      {name:'Mille pages',description:'Lire 1 000 pages cette année',emoji:'💫',unlocked:totalPagesRead>=1000},
      {name:'Grosse lectrice',description:'Lire 5 000 pages cette année',emoji:'🔥',unlocked:totalPagesRead>=5000},
      {name:'Exploratrice',description:'Découvrir 5 genres différents',emoji:'🧭',unlocked:genresRead.length>=5},
      {name:'Curiosité sans frontières',description:'Découvrir 10 genres différents',emoji:'🌈',unlocked:genresRead.length>=10},
      {name:'Pile grandissante',description:'Empiler 100 cm de livres',emoji:'🏗️',unlocked:totalPileHeight>=100},
      {name:'Dévoreuse de livres',description:'Terminer 20 livres dans l’année',emoji:'🦁',unlocked:yearBooks.length>=20}
    ]}
  ];
  const unlockedAchievements = achievementSections.reduce((sum,section)=>sum+section.medals.filter(medal=>medal.unlocked).length,0);
  const totalAchievements = achievementSections.reduce((sum,section)=>sum+section.medals.length,0);
  const latestBadges = achievementSections.flatMap(section=>section.medals.filter(medal=>medal.unlocked).map(medal=>({...medal,section:section.title}))).slice(-3).reverse();
  const latestBadge = latestBadges[0];
  const encouragement = latestBadge ? (latestBadge.name==='Lectrice assidue'?'Bien joué, lectrice assidue !':latestBadge.name==='Toute l’année'?'Quelle régularité, lectrice passionnée !':latestBadge.section==='Genres littéraires'?'Bravo, exploratrice littéraire !':latestBadge.section==='Badges d’objectifs'?'Impressionnante pile à lire !':latestBadge.name==='Dévoreuse de livres'?'Quelle dévoreuse de livres !':'Bravo, belle progression !') : 'Ton aventure de lectrice commence ici !';

  function openAdd(){ setEditing(null); setForm(emptyBook()); setShowCoverSources(false); setShowForm(true); }
  function sampleCoverPixel(event){const img=event.currentTarget;try{const rect=img.getBoundingClientRect();const x=Math.max(0,Math.min(img.naturalWidth-1,Math.floor((event.clientX-rect.left)/rect.width*img.naturalWidth)));const y=Math.max(0,Math.min(img.naturalHeight-1,Math.floor((event.clientY-rect.top)/rect.height*img.naturalHeight)));const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);const pixel=ctx.getImageData(x,y,1,1).data;const hex='#'+[pixel[0],pixel[1],pixel[2]].map(v=>v.toString(16).padStart(2,'0')).join('');setForm(current=>({...current,spine_color:hex}));}catch(error){setNotice('Cette image ne permet pas le prélèvement direct. Essaie la pipette système ou le sélecteur manuel.');}}
  async function pickSpineColor(){if(!('EyeDropper' in window)){setNotice('La pipette système n’est pas disponible sur ce navigateur. Tu peux toucher directement la couverture ci-dessous.');return;}try{const result=await new window.EyeDropper().open();setForm(current=>({...current,spine_color:result.sRGBHex}));}catch(error){if(error?.name!=='AbortError')setNotice('Impossible de prélever cette couleur.');}}
  function openEdit(book){ setEditing(book); setForm({...book, pages:book.pages ?? '', rating:book.rating ?? ''}); setShowCoverSources(false); setShowForm(true); }
  function duplicateBook(book){ setEditing(null); setForm({...book,id:crypto.randomUUID(),pages:book.pages ?? '',rating:book.rating ?? ''}); setShowCoverSources(false); setShowNewGenre(false); setNewGenre(''); setNotice('Copie prête : tu peux la modifier avant de l’enregistrer.'); }

  async function saveBook(e) {
    e.preventDefault(); setSaving(true); setNotice('');
    const payload = {...form, cover_url:form.cover_url || coverForIsbn(form.isbn), spine_color:form.spine_color||'', pages:form.pages === '' ? null : Number(form.pages), rating:form.rating === '' ? null : Number(form.rating), id:form.id || editing?.id || crypto.randomUUID(), updated_at:new Date().toISOString()};
    try {
      await putBook(payload);
      setBooks(await getBooks());
      setShowForm(false);
      setNotice('Livre enregistré sur cet appareil.');
    } catch (error) { setNotice('Impossible d’enregistrer ce livre. Vérifie l’espace disponible sur ton téléphone.'); }
    finally { setSaving(false); }
  }
  async function deleteBook(book) {
    if (!window.confirm('Supprimer ce livre de ta bibliothèque ?')) return;
    try { await removeBook(book.id); await refresh(); setShowForm(false); }
    catch (error) { setNotice('Impossible de supprimer ce livre.'); }
  }
  async function exportBackup() {
    const data = { format:'lectures-backup', version:1, exported_at:new Date().toISOString(), books:await getBooks() };
    const blob = new Blob([JSON.stringify(data,null,2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'BookApp-sauvegarde.json'; link.click();
    URL.revokeObjectURL(url);
    setNotice('Sauvegarde exportée. Conserve le fichier dans tes fichiers ou iCloud Drive.');
  }
  async function importBackup(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.format !== 'lectures-backup' || !Array.isArray(data.books)) throw new Error('invalid');
      if (!window.confirm('Importer cette sauvegarde et remplacer la bibliothèque actuelle ?')) return;
      await replaceBooks(data.books);
      await refresh();
      setNotice('Sauvegarde importée avec succès.');
    } catch (error) { setNotice('Fichier invalide : cette sauvegarde ne peut pas être importée.'); }
    finally { event.target.value = ''; }
  }

  function renderBookItem(book){return viewMode==='grid'?<button type="button" className="mosaic-tile" key={book.id} onClick={()=>openEdit(book)} title={book.title}><BookCover book={book}/></button>:<BookRow key={book.id} book={book} onOpen={openEdit}/>;}
  function renderShelf(year,list){
    const levels=[];for(let i=0;i<list.length;i+=14)levels.push(list.slice(i,i+14));
    return <section className="shelf-year-panel" key={year}><div className="shelf-year-heading"><div><span className="shelf-year-kicker">COLLECTION</span><h2>{year}</h2></div><strong>{list.length} livre{list.length>1?'s':''}</strong></div>
      <div className="shelf-scene">{levels.length?levels.map((layer,level)=><div className="shelf-level" key={level}><div className="shelf-books">{layer.map(book=>{
        const kind=(book.genre||'').toLocaleLowerCase('fr'),manga=/manga/.test(kind),comic=/bd|bande dessin|roman graphique|comic/.test(kind),height=Math.max(manga?88:comic?105:118,Math.min(158,Number(book.pages||220)*0.16)),width=Math.max(manga?12:comic?14:17,Math.min(42,Number(book.pages||180)*(manga ? 0.064 : comic ? 0.052 : 0.058)));
        return <ShelfSpine key={book.id} book={book} height={height} width={width} onOpen={openEdit}/>;
      })}</div><div className="shelf-board"/></div>):<p className="shelf-empty">Aucune lecture terminée en {year}.</p>}</div>
      <div className="shelf-year-foot"><span>{list.reduce((sum,book)=>sum+Number(book.pages||0),0).toLocaleString('fr-FR')} pages lues</span><span>Cliquer sur un livre pour le modifier</span></div></section>;
  }

  return <div className="app-shell">
    <main className="main-content">
      <section className="welcome"><div><p className="eyebrow">{new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(new Date()).toUpperCase()} <span className="date-version">· v{APP_VERSION}</span></p><h1>{tab==='bibliotheque'?'Ma bibliothèque':tab==='annee'?`Mon année ${new Date().getFullYear()}`:tab==='etagere'?'Mon étagère':tab==='statistiques'?'Mes statistiques':tab==='succes'?'Mes succès':'Mon espace'}</h1><p className="muted">{tab==='bibliotheque'?'Tous tes livres, au même endroit.':tab==='annee'?'Retrouve tes lectures mois après mois.':tab==='etagere'?'Tous les livres terminés, rangés sur ton étagère.':tab==='statistiques'?'Deux années de lecture en perspective.':tab==='succes'?'Des petits défis pour célébrer chaque page.':'Tes préférences et tes sauvegardes.'}</p></div><div className="welcome-actions"><button type="button" className={tab==='profil'?'account-shortcut active':'account-shortcut'} onClick={()=>setTab('profil')} aria-label="Mon compte" title="Mon compte"><span className="account-shortcut-icon">○</span><small>Mon compte</small></button>{tab==='bibliotheque' && <button className="primary add-top" onClick={openAdd}><span>＋</span> Ajouter</button>}</div></section>
      {notice && <div className="notice" role="status">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
      {loading ? <div className="empty-state">Ouverture de BookApp…</div> : tab==='bibliotheque' ? <>
        <div className="toolbar"><div className="view-switch" role="group" aria-label="Affichage de la bibliothèque"><button className={viewMode==='list'?'selected':''} onClick={()=>setViewMode('list')} aria-label="Vue en liste">☷</button><button className={viewMode==='grid'?'selected':''} onClick={()=>setViewMode('grid')} aria-label="Vue en mosaïque">▦</button></div><div className="searchbox"><span>⌕</span><input aria-label="Rechercher" placeholder="Titre, auteur…" value={search} onChange={e=>setSearch(e.target.value)}/></div><select aria-label="Filtrer les livres" value={filter} onChange={e=>setFilter(e.target.value)}><option value="tous">Tous</option><option value="lu">Lus</option><option value="en_cours">En cours</option><option value="abandonne">Abandonnés</option><option value="a_lire">À lire</option></select><select aria-label="Trier les livres" value={sortMode} onChange={e=>setSortMode(e.target.value)}><option value="incomplete">Incomplètes d'abord</option><option value="complete">Complètes d'abord</option><option value="title">Titre A–Z</option><option value="author">Auteur A–Z</option><option value="month">Mois de lecture</option></select></div>
        {filtered.length ? (sortMode==='month'&&viewMode==='list'?<div className="reading-groups">{readingGroups.map(group=><details className="reading-group month-card" key={group.key}><summary><div className="month-cover-backdrop"><BookCover book={group.items[0]}/></div><div className="month-cover-overlay"/><strong>{group.label}</strong><span>{group.items.length} livre{group.items.length>1?'s':''}</span></summary><div className="book-list">{group.items.map(book=><BookRow key={book.id} book={book} onOpen={openEdit}/>)}</div></details>)}</div>:viewMode==='grid'?<div className="cover-mosaic">{filtered.map(renderBookItem)}</div>:<div className="series-groups">{seriesGroups.map(group=>group.items.length>1?<details className="series-group" key={group.key} open><summary><span className="series-group-title">{group.label}</span><span>{group.items.length} tomes</span></summary><div className="book-list">{group.items.map(renderBookItem)}</div></details>:renderBookItem(group.items[0]))}</div>) : <div className="empty-state"><div className="empty-icon">▤</div><h2>{search?'Aucun résultat':'Ta bibliothèque commence ici.'}</h2><p className="muted">{search?'Essaie avec un autre titre ou auteur.':'Ajoute ton premier livre pour commencer à suivre tes lectures.'}</p>{!search && <button className="primary" onClick={openAdd}>Ajouter un livre</button>}</div>}
      </> : tab==='annee' ? <section className="year-timeline">
        {monthlyReads.filter(group=>Number(group.key.slice(0,4))===new Date().getFullYear()).length ? monthlyReads.filter(group=>Number(group.key.slice(0,4))===new Date().getFullYear()).map(group=><details className="reading-group year-month month-card" key={group.key}><summary><div className="month-cover-backdrop"><BookCover book={group.items[0]}/></div><div className="month-cover-overlay"/><strong>{group.label}</strong><span>{group.items.length} livre{group.items.length>1?'s':''}</span></summary><div className="book-list">{group.items.map(book=><BookRow key={book.id} book={book} onOpen={openEdit}/>)}</div></details>) : <div className="empty-state"><h2>Pas encore de lecture terminée</h2><p>Les livres apparaîtront ici dès qu’une date de fin sera renseignée.</p></div>}
      </section> : tab==='etagere' ? <section className="shelf-gallery">{shelfStats.map(item=>renderShelf(item.year,item.books))}</section> : tab==='statistiques' ? <section className="dashboard">
        <div className="stats-hero"><span className="stats-kicker">✦ TON ANNÉE EN LECTURES</span><div className="stats-hero-number">{finished.length}<small> livres terminés</small></div><p>{finished.reduce((sum,book)=>sum+Number(book.pages||0),0).toLocaleString('fr-FR')} pages tournées au fil des histoires.</p></div><div className="year-comparison">{yearStats.map(stat=><div className="year-card" key={stat.year}><span className="year-card-year">▣ {stat.year}</span><div className="year-card-metric"><span aria-hidden="true">📚</span><strong>{stat.list.length}</strong><small>livres terminés</small></div><div className="year-card-metric"><span aria-hidden="true">▤</span><strong>{stat.pages.toLocaleString('fr-FR')}</strong><small>pages lues</small></div></div>)}</div><div className="panel"><div className="panel-heading"><h2>⚖ 2025 face à 2026</h2><span>Comparaison visuelle</span></div>{[{label:'Livres terminés',values:yearStats.map(x=>x.list.length)},{label:'Pages lues',values:yearStats.map(x=>x.pages)}].map(row=>{const max=Math.max(1,...row.values);return <div className="metric-compare" key={row.label}><h3>{row.label}</h3>{row.values.map((value,index)=><button type="button" className="metric-compare-line" key={index} onClick={()=>setChartSelection({kind:'compare',year:yearStats[index].year,label:row.label,value})}><span>{yearStats[index].year}</span><div className="metric-compare-track"><i style={{width:(value/max*100)+'%',background:index===0?'#1020bb':'#d14b78'}}/></div><b>{value.toLocaleString('fr-FR')}</b></button>)}</div>})}</div><div className="panel pile-comparison-panel"><div className="panel-heading"><h2>📏 Jusqu’où vont tes lectures ?</h2><span>Épaisseur estimée · 0,06 mm/page</span></div><div className="pile-comparison">{yearStats.map(stat=><div className="pile-year" key={stat.year}><strong>{stat.year}</strong><div className="pile-visuals"><div className="pile-person-wrap"><span className="pile-animal" role="img" aria-label={animalForHeight(stat.heightCm).name}>{animalForHeight(stat.heightCm).emoji}</span><small>{animalForHeight(stat.heightCm).height} cm</small></div><div className="pile-stack-wrap"><div className="pile-stack" style={{height:Math.min(190,Math.max(3,stat.heightCm*0.9))+'px'}}>{stat.list.map(book=><i key={book.id} title={book.title} style={{height:Math.max(2,Math.min(12,Number(book.pages||180)*0.012))+'px',background:book.spine_color||genreVisual(book.genre).color}}/>)}</div><small>{stat.heightCm.toLocaleString('fr-FR',{maximumFractionDigits:1})} cm</small></div></div><p>Ta pile de {stat.heightCm.toLocaleString('fr-FR',{maximumFractionDigits:1})} cm est comparable à la hauteur d’un {animalForHeight(stat.heightCm).name} ({animalForHeight(stat.heightCm).height} cm).</p></div>)}</div><p className="chart-footnote">Comparaison à l’échelle : 1,70 m pour ta taille. Hauteur estimée à partir du nombre de pages.</p></div>
        {readingDelta>0?<div className="reading-cheer"><span>✦</span><div><strong>Quelle belle progression !</strong><p>Tu as terminé {readingDelta} livre{readingDelta>1?'s':''} de plus en 2026 qu’en 2025. Continue sur cette lancée !</p></div></div>:readingDelta===0?<div className="reading-cheer"><span>✦</span><div><strong>Une belle régularité !</strong><p>Tu as terminé autant de livres en 2026 qu’en 2025.</p></div></div>:<div className="reading-cheer"><span>↗</span><div><strong>Chaque lecture compte.</strong><p>Le plaisir de lire ne se mesure pas qu’au nombre de livres. À ton rythme !</p></div></div>}
        <div className="panel chart-panel"><div className="panel-heading"><h2>Ton rythme de lecture</h2><span>Livres terminés par mois</span></div><div className="line-chart-legend"><span><i className="legend-dot year-2025"/>2025</span><span><i className="legend-dot year-2026"/>2026</span></div>
          <svg className="reading-line-chart" viewBox="0 0 340 142" role="img" aria-label="Courbes comparant les livres terminés chaque mois en 2025 et 2026">{[0,1,2,3].map(step=><g key={step}><line x1="24" x2="330" y1={18+step*34} y2={18+step*34} className="chart-gridline"/><text x="3" y={21+step*34} className="chart-axis-label">{Math.round(monthlyChartMax*(3-step)/3)}</text></g>)}
            {monthlyChartData.map(series=><polyline key={series.year} points={series.values.map((value,index)=>`${26+index*27.4},${120-value/monthlyChartMax*96}`).join(' ')} className={`chart-line year-${series.year}`}/>)}
            {monthlyChartData.map(series=>series.values.map((value,index)=><circle key={series.year+'-'+index} cx={26+index*27.4} cy={120-value/monthlyChartMax*96} r="5" className={`chart-point year-${series.year}`} onClick={()=>setChartSelection({kind:'month',label:['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'][index],year:series.year,value})}/>))}
            {['J','F','M','A','M','J','J','A','S','O','N','D'].map((month,index)=><text key={index} x={26+index*27.4} y="139" className="chart-month">{month}</text>)}</svg>{chartSelection&&chartSelection.kind==='month'&&<div className="chart-detail"><span>{chartSelection.label} {chartSelection.year}</span><strong>{chartSelection.value} livre{chartSelection.value>1?'s':''} terminé{chartSelection.value>1?'s':''}</strong><button onClick={()=>setChartSelection(null)} aria-label="Fermer">×</button></div>}<p className="chart-footnote">Sélectionne un point pour afficher la valeur exacte. Axe horizontal : mois ; axe vertical : livres terminés.</p></div>
        <div className="panel"><div className="panel-heading"><h2>Genres explorés</h2><span>Répartition des lectures</span></div><div className="donut-years">{genreStats.map(group=><div className="donut-year" key={group.year}><div className="donut-heading"><strong>{group.year}</strong><span>{group.total} livres</span></div><div className="donut-layout"><div className="donut-chart-wrap"><button type="button" className="donut-chart" style={{background:donutGradient(group.items)}} onClick={()=>setChartSelection({kind:'genre',year:group.year,label:'Tous les genres',value:group.total})}><div><strong>{group.total}</strong><small>livres</small></div></button>{group.items.map(([genre,count],index)=>{const total=group.total||1,angle=group.items.slice(0,index).reduce((sum,item)=>sum+item[1],0)/total*360+count/total*180,rad=angle*Math.PI/180,radius=57,left=50+Math.cos(rad)*radius,top=50+Math.sin(rad)*radius;return <button type="button" key={genre} className="donut-chart-label" style={{left:left+'%',top:top+'%',background:genreVisual(genre).color}} onClick={()=>setChartSelection({kind:'genre',year:group.year,label:genre,value:count})} title={genre+' : '+Math.round(count/total*100)+' %'}>{(genre.length>10?genre.slice(0,9)+'…':genre)+' '+Math.round(count/total*100)+'%'}</button>})}</div><div className="donut-legend">{group.items.map(([genre,count])=>{const visual=genreVisual(genre);return <button type="button" className="donut-legend-item" key={genre} onClick={()=>setChartSelection({kind:'genre',year:group.year,label:genre,value:count})}><i style={{background:visual.color}}/><span>{genre} · {count} livre{count>1?'s':''}</span><b>{Math.round(count/(group.total||1)*100)} %</b></button>})}{!group.items.length&&<span className="muted tiny">Aucune lecture</span>}</div></div></div>)}</div></div>{chartSelection&&chartSelection.kind==='genre'&&<div className="chart-detail"><span>{chartSelection.year} · {chartSelection.label}</span><strong>{chartSelection.value} livre{chartSelection.value>1?'s':''}</strong><button onClick={()=>setChartSelection(null)} aria-label="Fermer">×</button></div>}
        {chartSelection&&chartSelection.kind==='compare'&&<div className="chart-detail"><span>{chartSelection.year} · {chartSelection.label}</span><strong>{chartSelection.value.toLocaleString('fr-FR')}</strong><button onClick={()=>setChartSelection(null)} aria-label="Fermer">×</button></div>}
      </section> : tab==='succes' ? <section className="achievements-page">
        <div className="achievement-overview"><div className="achievement-recap"><span className="achievement-kicker">TES DERNIERS SUCCÈS · {currentYear}</span><h2>{encouragement}</h2>{latestBadges.length?<div className="latest-badge-list">{latestBadges.map(badge=><span className="latest-badge" key={badge.name}><b>{badge.emoji}</b>{badge.name}</span>)}</div>:<p>Termine des livres pour débloquer tes premiers badges.</p>}</div><div className="achievement-ring" style={{'--achievement-progress':(unlockedAchievements/Math.max(1,totalAchievements)*100)+'%'}}><span>{Math.round(unlockedAchievements/Math.max(1,totalAchievements)*100)}%</span></div></div>
        <p className="achievement-year-note">Les badges repartent à zéro chaque 1er janvier. Tes livres des années précédentes restent bien dans ta bibliothèque.</p>
        <div className="annual-goal-card"><div><strong>Mon objectif de lecture</strong><span>{annualReadingGoal} livres en {currentYear}</span></div><input aria-label="Objectif annuel de livres" type="range" min="10" max="100" step="5" value={annualReadingGoal} onChange={e=>{const value=Number(e.target.value);setAnnualReadingGoal(value);try{localStorage.setItem('bookapp-annual-reading-goal',String(value));}catch{}}}/><div className="annual-goal-scale"><span>10 livres</span><strong>{annualReadingGoal} livres</strong><span>100 livres</span></div></div>
        <div className="achievement-list">{achievementSections.map(section=>{const earned=section.medals.filter(medal=>medal.unlocked);return <details className="achievement-category" key={section.title}><summary><div className="achievement-category-top"><span className="achievement-category-icon">{section.icon}</span><div className="achievement-category-title"><strong>{section.title}</strong><small>{earned.length} badge{earned.length>1?'s':''} obtenu{earned.length>1?'s':''} / {section.medals.length}</small></div><span className="achievement-chevron">⌄</span></div><div className="achievement-progress"><i style={{width:Math.min(100,earned.length/Math.max(1,section.medals.length)*100)+'%'}}/></div></summary><div className="achievement-medals achievement-badge-grid">{section.medals.map(medal=><button type="button" className={medal.unlocked?"achievement-medal unlocked":"achievement-medal locked"} key={medal.name} onClick={()=>setSelectedAchievement({...medal,section:section.title})}><span className="medal-symbol" style={section.title==='Genres littéraires'&&medal.unlocked?{background:genreBadgeStyle(medal.name).background,color:genreBadgeStyle(medal.name).color}:undefined}>{medal.unlocked?medal.emoji:'🔒'}</span><strong>{medal.name}</strong></button>)}</div></details>})}</div>
        {selectedAchievement&&<div className="achievement-modal-backdrop" onClick={()=>setSelectedAchievement(null)}><section className="achievement-modal" role="dialog" aria-modal="true" aria-label={selectedAchievement.name} onClick={e=>e.stopPropagation()}><button type="button" className="achievement-modal-close" onClick={()=>setSelectedAchievement(null)} aria-label="Fermer">×</button><span className={selectedAchievement.unlocked?"achievement-modal-art":"achievement-modal-art locked"} style={selectedAchievement.section==='Genres littéraires'&&selectedAchievement.unlocked?{background:genreBadgeStyle(selectedAchievement.name).background,color:genreBadgeStyle(selectedAchievement.name).color}:undefined}>{selectedAchievement.unlocked?selectedAchievement.emoji:'🔒'}</span><span className="achievement-modal-kicker">{selectedAchievement.section}</span><h2>{selectedAchievement.name}</h2><p>{selectedAchievement.description}</p>{selectedAchievement.unlocked?<span className="achievement-earned-label">✓ Badge obtenu</span>:<span className="achievement-locked-label">🔒 Badge bloqué · À débloquer</span>}</section></div>}
      </section> : <section className="panel profile-panel"><div className="profile-avatar">B/A</div><h2>BookApp</h2><p className="muted">Tes données restent dans le stockage de ce navigateur, sur cet appareil.</p><div className="profile-line"><span>Livres enregistrés</span><strong>{books.length}</strong></div><div className="profile-line"><span>Mode de stockage</span><strong>Local · hors ligne</strong></div><div className="profile-line"><span>Sauvegarde</span><strong>Fichier JSON</strong></div><button className="primary full" onClick={exportBackup}>Exporter ma sauvegarde</button><label className="secondary full import-label">Importer une sauvegarde<input type="file" accept="application/json,.json" onChange={importBackup}/></label><p className="tiny muted">Pense à exporter régulièrement tes données BookApp. Une sauvegarde peut être réimportée sur un autre appareil.</p></section>}
    </main>
    <nav className="bottom-nav" aria-label="Navigation principale"><button className={tab==='bibliotheque'?'active':''} onClick={()=>setTab('bibliotheque')}><span>▤</span><small>Bibliothèque</small></button><button className={tab==='annee'?'active':''} onClick={()=>setTab('annee')}><span>▦</span><small>Mon année</small></button><button className={tab==='etagere'?'active':''} onClick={()=>setTab('etagere')}><span>▥</span><small>Étagère</small></button><button className={tab==='statistiques'?'active':''} onClick={()=>setTab('statistiques')}><span>⌁</span><small>Stats</small></button><button className={tab==='succes'?'active':''} onClick={()=>setTab('succes')}><span>🏆</span><small>Succès</small></button><button className={tab==='profil'?'active':''} onClick={()=>setTab('profil')}><span>○</span><small>Espace</small></button></nav>
    {updateAvailable&&<div className="update-toast" role="dialog" aria-label="Mise à jour disponible"><span className="update-toast-icon">↻</span><div className="update-toast-copy"><strong>Une nouvelle version est prête</strong><p>BookApp peut être actualisée sans toucher à tes livres.</p></div><span className="update-version">v{APP_VERSION}</span><button className="primary update-toast-button" onClick={updateApp} disabled={checkingUpdate}>{checkingUpdate?'…':'Mettre à jour'}</button><button className="update-toast-close" onClick={()=>setUpdateAvailable(false)} aria-label="Plus tard">×</button></div>}
    {showForm && <div className="modal-backdrop" onClick={()=>setShowForm(false)}><section className="book-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><p className="eyebrow">{editing?'MODIFIER':'NOUVEAU LIVRE'}</p><h2>{editing?'Modifier le livre':'Ajouter un livre'}</h2></div><button className="icon-button" onClick={()=>setShowForm(false)} aria-label="Fermer">×</button></div><form onSubmit={saveBook} className="book-form"><label>Titre<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Titre du livre"/></label><label>Auteur<input value={form.author} onChange={e=>setForm({...form,author:e.target.value})} placeholder="Nom de l’auteur"/></label><div className="form-grid"><label>Série<input value={form.series||""} onChange={e=>setForm({...form,series:e.target.value})} placeholder="Nom de la série"/></label><label>Numéro du tome<input value={form.volume||""} onChange={e=>setForm({...form,volume:e.target.value})} placeholder="1, 2, hors-série…"/></label></div><div className="form-grid"><label>ISBN<input value={form.isbn||''} onChange={e=>setForm({...form,isbn:e.target.value.replace(/[^0-9Xx]/g,'')})} placeholder="978…" inputMode="numeric"/></label><label>Nombre de pages<input type="number" min="0" value={form.pages} onChange={e=>setForm({...form,pages:e.target.value})} placeholder="Ex. 420"/></label><div className="genre-choice-field"><span className="field-caption">Genre</span><div className="choice-chips genre-chips">{availableGenres.map(genre=><button type="button" key={genre} className={form.genre===genre?'choice-chip selected':'choice-chip'} onClick={()=>setForm({...form,genre})}>{genre}</button>)}{form.genre&&!availableGenres.includes(form.genre)&&<button type="button" className="choice-chip selected" onClick={()=>setForm({...form,genre})}>{form.genre}</button>}</div><button type="button" className="add-genre-toggle" onClick={()=>setShowNewGenre(v=>!v)}>{showNewGenre?'− Fermer':'＋ Ajouter un genre'}</button>{showNewGenre&&<div className="new-genre-row"><input value={newGenre} onChange={e=>setNewGenre(e.target.value)} placeholder="Nouveau genre…" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const value=newGenre.trim();if(value){setForm(current=>({...current,genre:value}));setNewGenre('');setShowNewGenre(false);}}}}/><button type="button" className="secondary" onClick={()=>{const value=newGenre.trim();if(value){setForm(current=>({...current,genre:value}));setNewGenre('');setShowNewGenre(false);}}}>Ajouter</button></div>}</div></div><div className="form-grid"><div className="status-field"><span className="field-caption">Statut</span><div className="choice-chips status-chips"><button type="button" className={form.status==='a_lire'?'choice-chip selected':'choice-chip'} onClick={()=>setForm({...form,status:'a_lire'})}>À lire</button><button type="button" className={form.status==='en_cours'?'choice-chip selected':'choice-chip'} onClick={()=>setForm({...form,status:'en_cours'})}>En cours</button><button type="button" className={form.status==='lu'?'choice-chip selected':'choice-chip'} onClick={()=>setForm({...form,status:'lu'})}>Lu</button></div></div><div className="rating-field"><span className="field-caption">Note</span><div className="rating-stars" role="radiogroup" aria-label="Note sur cinq étoiles">{[1,2,3,4,5].map(n=><button type="button" key={n} className={Number(form.rating||0)>=n?'rating-star filled':'rating-star'} onClick={()=>setForm({...form,rating:Number(form.rating)===n?null:String(n)})} role="radio" aria-checked={Number(form.rating||0)===n} aria-label={n+' étoile'+(n>1?'s':'')}>★</button>)}</div><small className="rating-hint">{form.rating?`${form.rating} / 5`:'Toucher une étoile pour noter'}</small></div></div><div className="form-grid"><label>Commencé le<input type="date" value={form.started_on||''} onChange={e=>setForm({...form,started_on:e.target.value})}/></label><label>Terminé le<input type="date" value={form.finished_on||''} onChange={e=>setForm({...form,finished_on:e.target.value})}/></label></div><div className="cover-edit-row"><div className="cover-preview"><BookCover book={form}/></div><label>Couverture (URL, facultatif)<input type="url" value={form.cover_url||''} onChange={e=>setForm({...form,cover_url:e.target.value})} onFocus={e=>e.currentTarget.select()} onClick={e=>e.currentTarget.select()} placeholder="https://…"/><small>L’aperçu se met à jour dès que le lien change.</small></label></div>
<div className="spine-color-editor"><div><strong>Couleur de la tranche</strong><small>Touche la couleur souhaitée sur cette couverture pour la prélever.</small></div><label className="spine-color-picker spine-color-trigger"><span>Choisir une couleur</span><span className="spine-color-swatch" style={{background:form.spine_color||'#9aa0aa'}} aria-hidden="true">✎</span><input aria-label="Choisir la couleur de la tranche" type="color" value={form.spine_color||"#9aa0aa"} onChange={e=>setForm({...form,spine_color:e.target.value})}/></label></div><button type="button" className="secondary cover-search-toggle" onClick={()=>setShowCoverSources(value=>!value)} aria-expanded={showCoverSources}>{showCoverSources?'Masquer les sources':'⌕ Chercher une couverture ailleurs'}</button>
{showCoverSources && <div className="cover-search-panel"><p>Rechercher « {form.title || 'titre du livre'} » {form.isbn ? '· ISBN '+form.isbn : ''}</p><div>
<a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent([form.isbn,form.title,form.author].filter(Boolean).join(' '))}`} target="_blank" rel="noreferrer">Google Images</a>
<a href={`https://www.fnac.com/SearchResult/ResultList.aspx?Search=${encodeURIComponent([form.isbn,form.title].filter(Boolean).join(' '))}`} target="_blank" rel="noreferrer">Fnac</a>
<a href={`https://www.cultura.com/search?q=${encodeURIComponent([form.isbn,form.title].filter(Boolean).join(' '))}`} target="_blank" rel="noreferrer">Cultura</a>
<a href={`https://www.amazon.fr/s?k=${encodeURIComponent([form.isbn,form.title].filter(Boolean).join(' '))}`} target="_blank" rel="noreferrer">Amazon</a>
<a href={`https://www.google.com/search?tbm=bks&q=${encodeURIComponent([form.isbn,form.title].filter(Boolean).join(' '))}`} target="_blank" rel="noreferrer">Google Books</a>
<a href={`https://openlibrary.org/search?q=${encodeURIComponent([form.isbn,form.title].filter(Boolean).join(' '))}`} target="_blank" rel="noreferrer">Open Library</a>
</div></div>}
<button type="button" className="secondary lookup-pages" onClick={lookupBookPages} disabled={pageLookupLoading}>{pageLookupLoading?'Recherche en cours…':'Rechercher le nombre de pages'}</button><div className="metadata-sources"><span>Rechercher / vérifier cette fiche</span><div>
<a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(form.title+' '+(form.author||''))}`} target="_blank" rel="noreferrer">Images</a>
<a href={`https://www.wikidata.org/w/index.php?search=${encodeURIComponent(form.title+' '+(form.author||''))}`} target="_blank" rel="noreferrer">Wikidata</a>
<a href={`https://fr.wikipedia.org/w/index.php?search=${encodeURIComponent(form.title)}`} target="_blank" rel="noreferrer">Wikipédia</a>
<a href={`https://gallica.bnf.fr/services/engine/search/sru?operation=searchRetrieve&version=1.2&query=${encodeURIComponent('dc.title all "'+(form.title||'')+'"')}`} target="_blank" rel="noreferrer">Gallica</a>
<a href={`https://www.fnac.com/SearchResult/ResultList.aspx?Search=${encodeURIComponent(form.isbn||form.title)}`} target="_blank" rel="noreferrer">Fnac</a>
<a href={`https://www.amazon.fr/s?k=${encodeURIComponent(form.isbn||form.title)}`} target="_blank" rel="noreferrer">Amazon</a>
</div></div><label>Impressions / notes<textarea rows="3" value={form.notes||''} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Ce que tu as pensé de ce livre…"/></label><div className="modal-actions">{editing && <><button type="button" className="secondary duplicate-book-button" onClick={()=>duplicateBook(editing)}>Dupliquer</button><button type="button" className="danger-link" onClick={()=>deleteBook(editing)}>Supprimer</button></>}<button type="button" className="secondary" onClick={()=>setShowForm(false)}>Annuler</button><button className="primary" type="submit" disabled={saving}>{saving?'Enregistrement…':'Enregistrer'}</button></div></form></section></div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
