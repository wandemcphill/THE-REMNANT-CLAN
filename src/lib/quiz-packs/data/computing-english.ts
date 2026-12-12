export interface PortFact {
  port: number;
  protocol: string;
  transport: "TCP" | "UDP" | "TCP/UDP";
  purpose: string;
}

export interface HttpStatusFact {
  code: number;
  phrase: string;
  category: "2xx Success" | "3xx Redirection" | "4xx Client Error" | "5xx Server Error";
  meaning: string;
}

export interface BigOFact {
  algorithm: string;
  complexity: string;
  note: string;
}

export interface VocabFact {
  word: string;
  partOfSpeech: "Adjective" | "Verb" | "Noun";
  definition: string;
  synonym: string;
  antonym: string;
  difficulty: "easy" | "medium" | "hard";
}

export interface IdiomFact {
  idiom: string;
  meaning: string;
}

export interface LiteratureFact {
  title: string;
  author: string;
  origin: string;
  year: number;
  highlight: string;
}

export const NETWORK_PORTS: readonly PortFact[] = [
  { port: 20, protocol: "FTP Data", transport: "TCP", purpose: "File Transfer Protocol data transfer channel" },
  { port: 21, protocol: "FTP Control", transport: "TCP", purpose: "File Transfer Protocol command and control" },
  { port: 22, protocol: "SSH", transport: "TCP", purpose: "Secure Shell encrypted remote login and tunneling" },
  { port: 23, protocol: "Telnet", transport: "TCP", purpose: "Unencrypted legacy remote terminal access" },
  { port: 25, protocol: "SMTP", transport: "TCP", purpose: "Simple Mail Transfer Protocol for routing email" },
  { port: 53, protocol: "DNS", transport: "TCP/UDP", purpose: "Domain Name System translating hostnames to IP addresses" },
  { port: 67, protocol: "DHCP Server", transport: "UDP", purpose: "Dynamic Host Configuration Protocol assigning IP addresses" },
  { port: 80, protocol: "HTTP", transport: "TCP", purpose: "Unencrypted Hypertext Transfer Protocol for web traffic" },
  { port: 110, protocol: "POP3", transport: "TCP", purpose: "Post Office Protocol v3 for downloading emails" },
  { port: 123, protocol: "NTP", transport: "UDP", purpose: "Network Time Protocol for clock synchronization" },
  { port: 143, protocol: "IMAP", transport: "TCP", purpose: "Internet Message Access Protocol for synced mailboxes" },
  { port: 443, protocol: "HTTPS", transport: "TCP", purpose: "HTTP over TLS/SSL encrypted web traffic" },
  { port: 445, protocol: "SMB", transport: "TCP", purpose: "Server Message Block Windows file and printer sharing" },
  { port: 587, protocol: "SMTP Submission", transport: "TCP", purpose: "Authenticated client-to-server email submission over TLS" },
  { port: 993, protocol: "IMAPS", transport: "TCP", purpose: "IMAP encrypted over TLS" },
  { port: 3306, protocol: "MySQL", transport: "TCP", purpose: "Default listener port for MySQL / MariaDB databases" },
  { port: 3389, protocol: "RDP", transport: "TCP/UDP", purpose: "Microsoft Remote Desktop Protocol" },
  { port: 5432, protocol: "PostgreSQL", transport: "TCP", purpose: "Default database server port for PostgreSQL" },
  { port: 6379, protocol: "Redis", transport: "TCP", purpose: "Default port for Redis in-memory key-value store" },
  { port: 27017, protocol: "MongoDB", transport: "TCP", purpose: "Default port for MongoDB document database" },
];

export const HTTP_STATUSES: readonly HttpStatusFact[] = [
  { code: 200, phrase: "OK", category: "2xx Success", meaning: "Request succeeded and returned the expected payload" },
  { code: 201, phrase: "Created", category: "2xx Success", meaning: "Request succeeded and created a new server resource" },
  { code: 204, phrase: "No Content", category: "2xx Success", meaning: "Request succeeded with intentionally empty response body" },
  { code: 301, phrase: "Moved Permanently", category: "3xx Redirection", meaning: "Resource URL has permanently changed to a new location" },
  { code: 302, phrase: "Found", category: "3xx Redirection", meaning: "Temporary redirect to a different URL" },
  { code: 304, phrase: "Not Modified", category: "3xx Redirection", meaning: "Client's cached representation is still current" },
  { code: 400, phrase: "Bad Request", category: "4xx Client Error", meaning: "Server rejected malformed syntax or invalid client input" },
  { code: 401, phrase: "Unauthorized", category: "4xx Client Error", meaning: "Valid authentication credentials are missing or invalid" },
  { code: 403, phrase: "Forbidden", category: "4xx Client Error", meaning: "Caller is recognized but lacks permission for the resource" },
  { code: 404, phrase: "Not Found", category: "4xx Client Error", meaning: "Requested endpoint or resource does not exist" },
  { code: 405, phrase: "Method Not Allowed", category: "4xx Client Error", meaning: "HTTP verb (e.g. POST/DELETE) is unsupported on this route" },
  { code: 409, phrase: "Conflict", category: "4xx Client Error", meaning: "Request conflicts with current server state (e.g. duplicate key)" },
  { code: 413, phrase: "Content Too Large", category: "4xx Client Error", meaning: "Uploaded request payload exceeds server size limit" },
  { code: 418, phrase: "I'm a teapot", category: "4xx Client Error", meaning: "Classic RFC 2324 April Fools HTTP status code" },
  { code: 422, phrase: "Unprocessable Content", category: "4xx Client Error", meaning: "Syntax parsed properly but semantic validation failed" },
  { code: 429, phrase: "Too Many Requests", category: "4xx Client Error", meaning: "Client exceeded the rate limit quota" },
  { code: 500, phrase: "Internal Server Error", category: "5xx Server Error", meaning: "Unexpected server-side exception prevented fulfillment" },
  { code: 502, phrase: "Bad Gateway", category: "5xx Server Error", meaning: "Proxy or gateway received an invalid upstream response" },
  { code: 503, phrase: "Service Unavailable", category: "5xx Server Error", meaning: "Server is temporarily overloaded or under maintenance" },
  { code: 504, phrase: "Gateway Timeout", category: "5xx Server Error", meaning: "Upstream server failed to respond before gateway timeout" },
];

export const BIG_O_FACTS: readonly BigOFact[] = [
  { algorithm: "Array index lookup (arr[i])", complexity: "O(1)", note: "Direct offset calculation in contiguous memory takes constant time." },
  { algorithm: "Hash table average lookup", complexity: "O(1)", note: "Good hash distribution resolves keys in constant expected time." },
  { algorithm: "Binary search on a sorted array", complexity: "O(log n)", note: "Halves the remaining search interval on every comparison." },
  { algorithm: "Balanced BST (AVL / Red-Black) search", complexity: "O(log n)", note: "Tree height stays logarithmic in the number of nodes." },
  { algorithm: "Linear scan of an unsorted array", complexity: "O(n)", note: "May inspect every element once in the worst case." },
  { algorithm: "Merge Sort worst-case time", complexity: "O(n log n)", note: "Divide-and-conquer merges sorted halves across log n levels." },
  { algorithm: "Heapsort worst-case time", complexity: "O(n log n)", note: "Extracts max/min n times from a binary heap of height log n." },
  { algorithm: "Bubble Sort worst-case time", complexity: "O(n²)", note: "Nested adjacent swaps take quadratic time on reversed input." },
  { algorithm: "Insertion Sort worst-case time", complexity: "O(n²)", note: "Shifts all preceding elements when input is reverse-sorted." },
  { algorithm: "Breadth-First Search (BFS) on a graph", complexity: "O(V + E)", note: "Visits each vertex V and edge E at most once." },
  { algorithm: "Depth-First Search (DFS) on a graph", complexity: "O(V + E)", note: "Explores every reachable vertex and adjacency edge linearly." },
  { algorithm: "Naive recursive Fibonacci", complexity: "O(2ⁿ)", note: "Recomputes overlapping subproblems exponentially without memoization." },
  { algorithm: "Generating all permutations of n items", complexity: "O(n!)", note: "There are n factorial distinct orderings to emit." },
  { algorithm: "Matrix multiplication (standard 3-loop)", complexity: "O(n³)", note: "Computes n² dot products of length n each." },
];

export const VOCAB_FACTS: readonly VocabFact[] = [
  { word: "Ephemeral", partOfSpeech: "Adjective", definition: "Lasting for only a very brief time", synonym: "Fleeting", antonym: "Permanent", difficulty: "medium" },
  { word: "Ubiquitous", partOfSpeech: "Adjective", definition: "Present, appearing, or found everywhere", synonym: "Omnipresent", antonym: "Rare", difficulty: "medium" },
  { word: "Benevolent", partOfSpeech: "Adjective", definition: "Well-meaning, kind, and charitable", synonym: "Compassionate", antonym: "Malevolent", difficulty: "easy" },
  { word: "Candid", partOfSpeech: "Adjective", definition: "Truthful, straightforward, and frank", synonym: "Honest", antonym: "Deceptive", difficulty: "easy" },
  { word: "Diligent", partOfSpeech: "Adjective", definition: "Showing careful, steady, and persistent effort", synonym: "Industrious", antonym: "Negligent", difficulty: "easy" },
  { word: "Pragmatic", partOfSpeech: "Adjective", definition: "Dealing with things sensibly and realistically", synonym: "Practical", antonym: "Impractical", difficulty: "medium" },
  { word: "Resilient", partOfSpeech: "Adjective", definition: "Able to recover quickly from hardship or setbacks", synonym: "Tough", antonym: "Fragile", difficulty: "easy" },
  { word: "Lucid", partOfSpeech: "Adjective", definition: "Expressed clearly and easy to understand", synonym: "Clear", antonym: "Obscure", difficulty: "medium" },
  { word: "Meticulous", partOfSpeech: "Adjective", definition: "Showing extreme attention to every tiny detail", synonym: "Thorough", antonym: "Careless", difficulty: "medium" },
  { word: "Tenacious", partOfSpeech: "Adjective", definition: "Holding firmly and refusing to give up easily", synonym: "Persistent", antonym: "Yielding", difficulty: "medium" },
  { word: "Eloquent", partOfSpeech: "Adjective", definition: "Fluent, persuasive, and graceful in speech or writing", synonym: "Articulate", antonym: "Inarticulate", difficulty: "easy" },
  { word: "Altruistic", partOfSpeech: "Adjective", definition: "Showing selfless concern for the wellbeing of others", synonym: "Selfless", antonym: "Selfish", difficulty: "medium" },
  { word: "Cacophony", partOfSpeech: "Noun", definition: "A harsh, discordant mixture of loud sounds", synonym: "Clamor", antonym: "Harmony", difficulty: "hard" },
  { word: "Magnanimous", partOfSpeech: "Adjective", definition: "Generous and forgiving, especially toward a rival", synonym: "Noble", antonym: "Petty", difficulty: "hard" },
  { word: "Voracious", partOfSpeech: "Adjective", definition: "Having a huge appetite or eager desire for something", synonym: "Insatiable", antonym: "Apathetic", difficulty: "medium" },
  { word: "Ambiguous", partOfSpeech: "Adjective", definition: "Open to more than one possible interpretation", synonym: "Unclear", antonym: "Explicit", difficulty: "easy" },
  { word: "Mitigate", partOfSpeech: "Verb", definition: "To make something less severe, painful, or serious", synonym: "Alleviate", antonym: "Aggravate", difficulty: "medium" },
  { word: "Corroborate", partOfSpeech: "Verb", definition: "To confirm or give supporting evidence to a claim", synonym: "Verify", antonym: "Contradict", difficulty: "hard" },
  { word: "Frugal", partOfSpeech: "Adjective", definition: "Economical and careful with money or resources", synonym: "Thrifty", antonym: "Extravagant", difficulty: "easy" },
  { word: "Gregarious", partOfSpeech: "Adjective", definition: "Fond of company and naturally sociable", synonym: "Outgoing", antonym: "Reclusive", difficulty: "hard" },
  { word: "Laconic", partOfSpeech: "Adjective", definition: "Using very few words; concisely brief", synonym: "Terse", antonym: "Verbose", difficulty: "hard" },
  { word: "Nefarious", partOfSpeech: "Adjective", definition: "Wicked, villainous, or criminal in intent", synonym: "Sinister", antonym: "Virtuous", difficulty: "hard" },
  { word: "Obfuscate", partOfSpeech: "Verb", definition: "To deliberately make something unclear or confusing", synonym: "Cloud", antonym: "Clarify", difficulty: "hard" },
  { word: "Paradigm", partOfSpeech: "Noun", definition: "A typical example, pattern, or governing model", synonym: "Archetype", antonym: "Anomaly", difficulty: "medium" },
  { word: "Quintessential", partOfSpeech: "Adjective", definition: "Representing the most perfect example of a quality", synonym: "Classic", antonym: "Atypical", difficulty: "hard" },
  { word: "Sagacious", partOfSpeech: "Adjective", definition: "Having keen mental discernment and sound judgment", synonym: "Wise", antonym: "Foolish", difficulty: "hard" },
  { word: "Transient", partOfSpeech: "Adjective", definition: "Lasting only for a short stay or temporary period", synonym: "Temporary", antonym: "Enduring", difficulty: "medium" },
  { word: "Venerable", partOfSpeech: "Adjective", definition: "Accorded great respect because of age, wisdom, or character", synonym: "Respected", antonym: "Disreputable", difficulty: "hard" },
  { word: "Zealous", partOfSpeech: "Adjective", definition: "Showing intense passion and energy for a cause", synonym: "Fervent", antonym: "Indifferent", difficulty: "medium" },
  { word: "Aesthetic", partOfSpeech: "Adjective", definition: "Concerned with beauty or artistic appreciation", synonym: "Artistic", antonym: "Unattractive", difficulty: "easy" },
  { word: "Bolster", partOfSpeech: "Verb", definition: "To support, strengthen, or prop up", synonym: "Reinforce", antonym: "Undermine", difficulty: "medium" },
  { word: "Catalyst", partOfSpeech: "Noun", definition: "A person or substance that precipitates rapid change", synonym: "Spark", antonym: "Deterrent", difficulty: "easy" },
  { word: "Deference", partOfSpeech: "Noun", definition: "Humble submission and polite respect", synonym: "Respect", antonym: "Defiance", difficulty: "medium" },
  { word: "Enigma", partOfSpeech: "Noun", definition: "A person or thing that is mysterious and hard to explain", synonym: "Mystery", antonym: "Certainty", difficulty: "easy" },
  { word: "Fortitude", partOfSpeech: "Noun", definition: "Courage and strength in enduring pain or adversity", synonym: "Bravery", antonym: "Cowardice", difficulty: "medium" },
  { word: "Harbinger", partOfSpeech: "Noun", definition: "A sign or messenger announcing the approach of something", synonym: "Forerunner", antonym: "Aftermath", difficulty: "hard" },
];

export const IDIOM_FACTS: readonly IdiomFact[] = [
  { idiom: "Bite the bullet", meaning: "Face a difficult or unpleasant situation with courage" },
  { idiom: "Burn the midnight oil", meaning: "Work or study late into the night" },
  { idiom: "Hit the nail on the head", meaning: "Describe or identify something with complete accuracy" },
  { idiom: "A blessing in disguise", meaning: "Something that seemed bad at first but turned out beneficial" },
  { idiom: "Break the ice", meaning: "Ease social tension and start a friendly conversation" },
  { idiom: "Cut corners", meaning: "Do something cheaply or hastily by sacrificing quality" },
  { idiom: "Go the extra mile", meaning: "Make a special additional effort beyond what is expected" },
  { idiom: "In the same boat", meaning: "Facing the exact same difficult circumstances together" },
  { idiom: "Once in a blue moon", meaning: "Happening very rarely" },
  { idiom: "Spill the beans", meaning: "Accidentally or prematurely reveal a secret" },
  { idiom: "Under the weather", meaning: "Feeling slightly ill or unwell" },
  { idiom: "Beat around the bush", meaning: "Avoid getting straight to the main point" },
  { idiom: "Cost an arm and a leg", meaning: "Be extraordinarily expensive" },
  { idiom: "Read between the lines", meaning: "Understand an implied meaning that is not directly stated" },
  { idiom: "Weather the storm", meaning: "Survive and come safely through a crisis or tough season" },
  { idiom: "Turn over a new leaf", meaning: "Make a fresh start and adopt better habits" },
];

export const LITERATURE_FACTS: readonly LiteratureFact[] = [
  { title: "Things Fall Apart", author: "Chinua Achebe", origin: "Nigeria", year: 1958, highlight: "Follows Okonkwo in Umuofia as colonial forces arrive in Igboland" },
  { title: "The Lion and the Jewel", author: "Wole Soyinka", origin: "Nigeria", year: 1959, highlight: "Celebrated comedic play exploring tradition and modernity in Ilujinle" },
  { title: "Half of a Yellow Sun", author: "Chimamanda Ngozi Adichie", origin: "Nigeria", year: 2006, highlight: "Orange Prize-winning novel set before and during the Nigerian Civil War" },
  { title: "The Joys of Motherhood", author: "Buchi Emecheta", origin: "Nigeria", year: 1979, highlight: "Chronicles Nnu Ego's sacrifices and resilience in colonial Lagos" },
  { title: "The Famished Road", author: "Ben Okri", origin: "Nigeria", year: 1991, highlight: "Booker Prize-winning novel narrated by Azaro, an abiku spirit child" },
  { title: "The Secret Lives of Baba Segi's Wives", author: "Lola Shoneyin", origin: "Nigeria", year: 2010, highlight: "Satirical portrait of polygamy and hidden truths in Ibadan" },
  { title: "Stay with Me", author: "Ayobami Adebayo", origin: "Nigeria", year: 2017, highlight: "Acclaimed family drama set in 1980s Ilesa, Nigeria" },
  { title: "Weep Not, Child", author: "Ngugi wa Thiong'o", origin: "Kenya", year: 1964, highlight: "First major East African English novel, set during the Mau Mau uprising" },
  { title: "Nervous Conditions", author: "Tsitsi Dangarembga", origin: "Zimbabwe", year: 1988, highlight: "Coming-of-age classic following Tambu's pursuit of education in Rhodesia" },
  { title: "So Long a Letter", author: "Mariama Ba", origin: "Senegal", year: 1979, highlight: "Epistolary masterpiece examining women's lives in post-independence Senegal" },
  { title: "Homegoing", author: "Yaa Gyasi", origin: "Ghana / USA", year: 2016, highlight: "Traces two half-sisters and eight generations across Ghana and America" },
  { title: "Hamlet", author: "William Shakespeare", origin: "England", year: 1603, highlight: "Tragedy of the Prince of Denmark featuring 'To be, or not to be'" },
  { title: "Pride and Prejudice", author: "Jane Austen", origin: "England", year: 1813, highlight: "Witty social novel following Elizabeth Bennet and Fitzwilliam Darcy" },
  { title: "1984", author: "George Orwell", origin: "England", year: 1949, highlight: "Dystopian classic introducing Big Brother and Thoughtcrime" },
  { title: "To Kill a Mockingbird", author: "Harper Lee", origin: "United States", year: 1960, highlight: "Explores racial justice in Alabama through Scout and Atticus Finch" },
  { title: "One Hundred Years of Solitude", author: "Gabriel Garcia Marquez", origin: "Colombia", year: 1967, highlight: "Landmark magical-realist saga of the Buendia family in Macondo" },
  { title: "The Alchemist", author: "Paulo Coelho", origin: "Brazil", year: 1988, highlight: "Allegorical journey of shepherd Santiago pursuing his Personal Legend" },
  { title: "The Odyssey", author: "Homer", origin: "Ancient Greece", year: -700, highlight: "Epic poem recounting Odysseus's ten-year voyage home to Ithaca" },
  { title: "Crime and Punishment", author: "Fyodor Dostoevsky", origin: "Russia", year: 1866, highlight: "Psychological novel centered on Raskolnikov's guilt in St. Petersburg" },
  { title: "The Great Gatsby", author: "F. Scott Fitzgerald", origin: "United States", year: 1925, highlight: "Jazz Age critique of wealth and illusion on Long Island" },
];
