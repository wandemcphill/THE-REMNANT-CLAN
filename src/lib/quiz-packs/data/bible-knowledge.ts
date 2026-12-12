import type { CuratedFact } from "@/lib/quiz-packs/data/nigeria-facts";

export interface BibleBookFact {
  order: number;
  name: string;
  testament: "Old Testament" | "New Testament";
  division:
    | "Pentateuch (Law)"
    | "Historical Books"
    | "Poetry & Wisdom"
    | "Major Prophets"
    | "Minor Prophets"
    | "Gospels"
    | "Church History"
    | "Pauline Epistles"
    | "General Epistles"
    | "Prophecy (Apocalyptic)";
  chapters: number;
  author: string;
  keyTheme: string;
}

type BookTuple = [
  number,
  string,
  BibleBookFact["testament"],
  BibleBookFact["division"],
  number,
  string,
  string,
];

const RAW_BIBLE_BOOKS: readonly BookTuple[] = [
  [1, "Genesis", "Old Testament", "Pentateuch (Law)", 50, "Moses", "Creation, the Fall, the Flood, and the Patriarchs"],
  [2, "Exodus", "Old Testament", "Pentateuch (Law)", 40, "Moses", "Deliverance from Egypt and the Covenant at Mount Sinai"],
  [3, "Leviticus", "Old Testament", "Pentateuch (Law)", 27, "Moses", "Holiness, worship, priesthood, and sacrificial laws"],
  [4, "Numbers", "Old Testament", "Pentateuch (Law)", 36, "Moses", "Israel's 40-year wilderness journey and census"],
  [5, "Deuteronomy", "Old Testament", "Pentateuch (Law)", 34, "Moses", "Moses's farewell speeches renewing the Law before Canaan"],
  [6, "Joshua", "Old Testament", "Historical Books", 24, "Joshua", "Entry into the Promised Land and division among tribes"],
  [7, "Judges", "Old Testament", "Historical Books", 21, "Samuel (traditional)", "Cycles of deliverance through Deborah, Gideon, and Samson"],
  [8, "Ruth", "Old Testament", "Historical Books", 4, "Samuel (traditional)", "Loyal love, kinsman-redeemer Boaz, and David's lineage"],
  [9, "1 Samuel", "Old Testament", "Historical Books", 31, "Samuel / Nathan / Gad", "Prophet Samuel, King Saul, and the anointing of David"],
  [10, "2 Samuel", "Old Testament", "Historical Books", 24, "Nathan / Gad", "King David's reign over Israel and the Davidic Covenant"],
  [11, "1 Kings", "Old Testament", "Historical Books", 22, "Jeremiah (traditional)", "Solomon's Temple, divided kingdom, and Prophet Elijah"],
  [12, "2 Kings", "Old Testament", "Historical Books", 25, "Jeremiah (traditional)", "Prophet Elisha and the exiles of Israel and Judah"],
  [13, "1 Chronicles", "Old Testament", "Historical Books", 29, "Ezra (traditional)", "Genealogies and David's preparation for Temple worship"],
  [14, "2 Chronicles", "Old Testament", "Historical Books", 36, "Ezra (traditional)", "Solomon's Temple dedication and the kings of Judah"],
  [15, "Ezra", "Old Testament", "Historical Books", 10, "Ezra", "Return from Babylonian exile and rebuilding the Temple"],
  [16, "Nehemiah", "Old Testament", "Historical Books", 13, "Nehemiah", "Rebuilding the walls of Jerusalem in 52 days"],
  [17, "Esther", "Old Testament", "Historical Books", 10, "Mordecai (traditional)", "God's providence saving the Jews through Queen Esther"],
  [18, "Job", "Old Testament", "Poetry & Wisdom", 42, "Unknown / Moses (traditional)", "Faithfulness through suffering and God's sovereignty"],
  [19, "Psalms", "Old Testament", "Poetry & Wisdom", 150, "David & others", "Israel's songbook of praise, lament, and thanksgiving"],
  [20, "Proverbs", "Old Testament", "Poetry & Wisdom", 31, "Solomon & wise men", "Practical wisdom rooted in the fear of the Lord"],
  [21, "Ecclesiastes", "Old Testament", "Poetry & Wisdom", 12, "Solomon (the Preacher)", "Searching for meaning under the sun and fearing God"],
  [22, "Song of Solomon", "Old Testament", "Poetry & Wisdom", 8, "Solomon", "Poetic celebration of faithful covenant love"],
  [23, "Isaiah", "Old Testament", "Major Prophets", 66, "Isaiah", "Holiness of God, judgment, and prophecies of the Messiah"],
  [24, "Jeremiah", "Old Testament", "Major Prophets", 52, "Jeremiah", "The weeping prophet's warnings and the New Covenant promise"],
  [25, "Lamentations", "Old Testament", "Major Prophets", 5, "Jeremiah", "Poetic grief over Jerusalem and God's new morning mercies"],
  [26, "Ezekiel", "Old Testament", "Major Prophets", 48, "Ezekiel", "Visions of God's glory, Valley of Dry Bones, and restoration"],
  [27, "Daniel", "Old Testament", "Major Prophets", 12, "Daniel", "Faithfulness in Babylon, the lions' den, and kingdom visions"],
  [28, "Hosea", "Old Testament", "Minor Prophets", 14, "Hosea", "God's steadfast covenant love toward an unfaithful people"],
  [29, "Joel", "Old Testament", "Minor Prophets", 3, "Joel", "Locust plague, repentance, and outpouring of God's Spirit"],
  [30, "Amos", "Old Testament", "Minor Prophets", 9, "Amos", "Call for social justice and righteousness to roll like a river"],
  [31, "Obadiah", "Old Testament", "Minor Prophets", 1, "Obadiah", "Shortest Old Testament book pronouncing judgment on Edom"],
  [32, "Jonah", "Old Testament", "Minor Prophets", 4, "Jonah", "God's mercy toward Nineveh and the prophet in the great fish"],
  [33, "Micah", "Old Testament", "Minor Prophets", 7, "Micah", "Do justice, love mercy, walk humbly, and Messiah born in Bethlehem"],
  [34, "Nahum", "Old Testament", "Minor Prophets", 3, "Nahum", "Prophecy announcing the fall of Nineveh"],
  [35, "Habakkuk", "Old Testament", "Minor Prophets", 3, "Habakkuk", "Dialogue with God: the righteous shall live by faith"],
  [36, "Zephaniah", "Old Testament", "Minor Prophets", 3, "Zephaniah", "The Day of the Lord and God rejoicing over His remnant"],
  [37, "Haggai", "Old Testament", "Minor Prophets", 2, "Haggai", "Urging returned exiles to prioritize rebuilding God's house"],
  [38, "Zechariah", "Old Testament", "Minor Prophets", 14, "Zechariah", "Not by might nor by power, but by My Spirit"],
  [39, "Malachi", "Old Testament", "Minor Prophets", 4, "Malachi", "Final Old Testament call to faithful worship and tithing"],
  [40, "Matthew", "New Testament", "Gospels", 28, "Matthew", "Jesus as promised Messiah-King, Sermon on the Mount, Great Commission"],
  [41, "Mark", "New Testament", "Gospels", 16, "John Mark", "Fast-paced Gospel presenting Jesus as the Suffering Servant"],
  [42, "Luke", "New Testament", "Gospels", 24, "Luke", "Orderly account highlighting Jesus's compassion, Good Samaritan, and Prodigal Son"],
  [43, "John", "New Testament", "Gospels", 21, "John", "Seven 'I AM' statements, Wedding at Cana, and eternal life in Christ"],
  [44, "Acts", "New Testament", "Church History", 28, "Luke", "Pentecost, birth of the early Church, and Paul's missionary journeys"],
  [45, "Romans", "New Testament", "Pauline Epistles", 16, "Paul", "Justification by faith, grace, and life in the Holy Spirit"],
  [46, "1 Corinthians", "New Testament", "Pauline Epistles", 16, "Paul", "Church unity, spiritual gifts, the Love Chapter (13), and resurrection"],
  [47, "2 Corinthians", "New Testament", "Pauline Epistles", 13, "Paul", "God's strength made perfect in weakness and cheerful generosity"],
  [48, "Galatians", "New Testament", "Pauline Epistles", 6, "Paul", "Freedom in Christ by grace and the Fruit of the Spirit"],
  [49, "Ephesians", "New Testament", "Pauline Epistles", 6, "Paul", "Identity in Christ, church unity, and the full Armor of God"],
  [50, "Philippians", "New Testament", "Pauline Epistles", 4, "Paul", "Joy in every circumstance and 'I can do all things through Christ'"],
  [51, "Colossians", "New Testament", "Pauline Epistles", 4, "Paul", "The supremacy and fullness of Christ over all creation"],
  [52, "1 Thessalonians", "New Testament", "Pauline Epistles", 5, "Paul", "Encouragement in holiness and hope in Christ's return"],
  [53, "2 Thessalonians", "New Testament", "Pauline Epistles", 3, "Paul", "Perseverance, diligence in work, and clarity on the Day of the Lord"],
  [54, "1 Timothy", "New Testament", "Pauline Epistles", 6, "Paul", "Pastoral guidance on church leadership and sound doctrine"],
  [55, "2 Timothy", "New Testament", "Pauline Epistles", 4, "Paul", "Paul's final charge: 'Fight the good fight' and all Scripture is God-breathed"],
  [56, "Titus", "New Testament", "Pauline Epistles", 3, "Paul", "Appointing elders in Crete and adorning the gospel with good works"],
  [57, "Philemon", "New Testament", "Pauline Epistles", 1, "Paul", "Paul's personal appeal for reconciliation with Onesimus"],
  [58, "Hebrews", "New Testament", "General Epistles", 13, "Unknown (early apostolic)", "Jesus our Great High Priest and the Hall of Faith (Chapter 11)"],
  [59, "James", "New Testament", "General Epistles", 5, "James", "Practical faith shown through deeds, taming the tongue, and wisdom"],
  [60, "1 Peter", "New Testament", "General Epistles", 5, "Peter", "Living hope for believers as a royal priesthood amidst trials"],
  [61, "2 Peter", "New Testament", "General Epistles", 3, "Peter", "Growing in grace, guarding against false teachers, and God's patience"],
  [62, "1 John", "New Testament", "General Epistles", 5, "John", "Walking in the light, assurance of salvation, and 'God is love'"],
  [63, "2 John", "New Testament", "General Epistles", 1, "John", "Walking in truth and love while discerning false teaching"],
  [64, "3 John", "New Testament", "General Epistles", 1, "John", "Commending Gaius for hospitality toward gospel workers"],
  [65, "Jude", "New Testament", "General Epistles", 1, "Jude", "Contending earnestly for the faith and classic closing doxology"],
  [66, "Revelation", "New Testament", "Prophecy (Apocalyptic)", 22, "John", "Letters to the seven churches, victory of the Lamb, and New Jerusalem"],
];

export const BIBLE_BOOKS: readonly BibleBookFact[] = RAW_BIBLE_BOOKS.map(
  ([order, name, testament, division, chapters, author, keyTheme]) => ({
    order,
    name,
    testament,
    division,
    chapters,
    author,
    keyTheme,
  }),
);

export const BIBLE_CURATED_FACTS: readonly CuratedFact[] = [
  { subcategory: "prophets_kings", difficulty: "easy", prompt: "Which young shepherd defeated Goliath with a sling and a smooth stone?", answer: "David", distractors: ["Samson", "Gideon", "Joshua"], explanation: "1 Samuel 17 records young David trusting the Lord of Hosts to defeat Goliath." },
  { subcategory: "old_testament", difficulty: "easy", prompt: "On which mountain did Moses receive the Ten Commandments?", answer: "Mount Sinai", distractors: ["Mount Carmel", "Mount Zion", "Mount Ararat"], explanation: "Exodus 19–20 describes God giving the Ten Commandments to Moses on Mount Sinai." },
  { subcategory: "prophets_kings", difficulty: "easy", prompt: "Who was swallowed by a great fish after fleeing from Nineveh?", answer: "Jonah", distractors: ["Nahum", "Amos", "Micah"], explanation: "Jonah spent three days and three nights inside the great fish before preaching in Nineveh." },
  { subcategory: "parables_miracles", difficulty: "easy", prompt: "What was Jesus's very first recorded miracle in the Gospel of John?", answer: "Turning water into wine at Cana", distractors: ["Walking on water", "Healing blind Bartimaeus", "Calming the storm"], explanation: "John 2:1–11 recounts Jesus turning water into wine at the wedding in Cana of Galilee." },
  { subcategory: "old_testament", difficulty: "easy", prompt: "How many days and nights did rain fall during Noah's flood?", answer: "40 days and 40 nights", distractors: ["7 days and 7 nights", "12 days and 12 nights", "70 days and 70 nights"], explanation: "Genesis 7:12 states rain fell on the earth for forty days and forty nights." },
  { subcategory: "old_testament", difficulty: "easy", prompt: "Who was given a colorful coat by his father Jacob and later became governor of Egypt?", answer: "Joseph", distractors: ["Benjamin", "Judah", "Reuben"], explanation: "Genesis 37–41 tells how Joseph rose from slavery and prison to second-in-command of Egypt." },
  { subcategory: "prophets_kings", difficulty: "easy", prompt: "Which wise king of Israel built the First Temple in Jerusalem?", answer: "King Solomon", distractors: ["King Saul", "King Hezekiah", "King Josiah"], explanation: "1 Kings 6 records Solomon building the Temple after asking God for wisdom." },
  { subcategory: "old_testament", difficulty: "easy", prompt: "How many plagues did God send upon Egypt before Pharaoh released Israel?", answer: "10 plagues", distractors: ["7 plagues", "12 plagues", "3 plagues"], explanation: "Exodus 7–12 recounts the ten plagues ending with the Passover." },
  { subcategory: "prophets_kings", difficulty: "medium", prompt: "On which mountain did Prophet Elijah challenge the 450 prophets of Baal?", answer: "Mount Carmel", distractors: ["Mount Horeb", "Mount Tabor", "Mount Nebo"], explanation: "1 Kings 18 describes fire falling from heaven on Elijah's water-soaked altar on Mount Carmel." },
  { subcategory: "prophets_kings", difficulty: "medium", prompt: "Which three Hebrew friends survived Nebuchadnezzar's blazing fiery furnace?", answer: "Shadrach, Meshach, and Abednego", distractors: ["Peter, James, and John", "Shem, Ham, and Japheth", "Aaron, Hur, and Joshua"], explanation: "Daniel 3 records Shadrach, Meshach, and Abednego emerging unharmed from the furnace." },
  { subcategory: "old_testament", difficulty: "medium", prompt: "Which female judge and prophetess led Israel to victory alongside Barak?", answer: "Deborah", distractors: ["Miriam", "Hannah", "Abigail"], explanation: "Judges 4–5 celebrates Deborah as a judge, prophetess, and mother in Israel." },
  { subcategory: "old_testament", difficulty: "medium", prompt: "Who said to her mother-in-law Naomi, 'Where you go I will go, and your God will be my God'?", answer: "Ruth", distractors: ["Orpah", "Esther", "Rahab"], explanation: "Ruth 1:16 captures Ruth's faithful vow to Naomi." },
  { subcategory: "old_testament", difficulty: "medium", prompt: "How many times did the Israelites march around Jericho on the seventh day?", answer: "7 times", distractors: ["1 time", "3 times", "12 times"], explanation: "Joshua 6:15 records Israel marching around Jericho once for six days and seven times on the seventh day." },
  { subcategory: "prophets_kings", difficulty: "hard", prompt: "In how many days did Nehemiah and the people rebuild the broken wall of Jerusalem?", answer: "52 days", distractors: ["40 days", "70 days", "120 days"], explanation: "Nehemiah 6:15 states the wall was completed in fifty-two days." },
  { subcategory: "old_testament", difficulty: "hard", prompt: "Who was the oldest person recorded in the Bible, living 969 years?", answer: "Methuselah", distractors: ["Adam", "Noah", "Enoch"], explanation: "Genesis 5:27 records Methuselah's lifespan as 969 years." },
  { subcategory: "parables_miracles", difficulty: "easy", prompt: "How many loaves of bread and fish did Jesus multiply to feed the 5,000 men?", answer: "5 loaves and 2 fish", distractors: ["7 loaves and 5 fish", "3 loaves and 3 fish", "12 loaves and 1 fish"], explanation: "All four Gospels record Jesus feeding 5,000 from five barley loaves and two fish." },
  { subcategory: "parables_miracles", difficulty: "easy", prompt: "Which friend did Jesus raise from the dead in Bethany after four days in the tomb?", answer: "Lazarus", distractors: ["Stephen", "Barnabas", "Nicodemus"], explanation: "John 11 recounts Jesus calling 'Lazarus, come out!' after four days." },
  { subcategory: "parables_miracles", difficulty: "easy", prompt: "Which short tax collector climbed a sycamore tree in Jericho to see Jesus?", answer: "Zacchaeus", distractors: ["Matthew", "Bartimaeus", "Cornelius"], explanation: "Luke 19:1–10 tells how Zacchaeus climbed a sycamore tree and hosted Jesus at his house." },
  { subcategory: "new_testament", difficulty: "easy", prompt: "In which town was Jesus born according to the Gospels of Matthew and Luke?", answer: "Bethlehem", distractors: ["Nazareth", "Capernaum", "Bethany"], explanation: "Jesus was born in Bethlehem of Judea, fulfilling Micah 5:2, and grew up in Nazareth." },
  { subcategory: "new_testament", difficulty: "easy", prompt: "Who baptized Jesus in the Jordan River?", answer: "John the Baptist", distractors: ["Simon Peter", "Andrew", "Philip"], explanation: "Matthew 3 records John the Baptist baptizing Jesus in the Jordan." },
  { subcategory: "new_testament", difficulty: "medium", prompt: "Who was the first Christian martyr recorded in the Book of Acts?", answer: "Stephen", distractors: ["James", "Barnabas", "Silas"], explanation: "Acts 7 recounts Stephen's bold testimony and martyrdom in Jerusalem." },
  { subcategory: "new_testament", difficulty: "medium", prompt: "On the road to which city did Saul of Tarsus encounter the risen Christ?", answer: "Damascus", distractors: ["Antioch", "Corinth", "Ephesus"], explanation: "Acts 9 describes Saul's dramatic conversion on the Damascus road." },
  { subcategory: "new_testament", difficulty: "medium", prompt: "In which city were the disciples of Jesus first called 'Christians'?", answer: "Antioch", distractors: ["Jerusalem", "Rome", "Philippi"], explanation: "Acts 11:26 states the disciples were called Christians first at Antioch." },
  { subcategory: "new_testament", difficulty: "medium", prompt: "Which woman from Thyatira, a seller of purple cloth, was Paul's first recorded European convert?", answer: "Lydia", distractors: ["Priscilla", "Dorcas (Tabitha)", "Phoebe"], explanation: "Acts 16:14–15 tells how Lydia opened her heart and home to Paul's team in Philippi." },
  { subcategory: "verses_teachings", difficulty: "easy", prompt: "Which Psalm begins with 'The Lord is my shepherd; I shall not want'?", answer: "Psalm 23", distractors: ["Psalm 1", "Psalm 91", "Psalm 121"], explanation: "Psalm 23, written by David, is one of the most beloved passages in Scripture." },
  { subcategory: "verses_teachings", difficulty: "easy", prompt: "Which chapter of 1 Corinthians is famously known as the 'Love Chapter'?", answer: "1 Corinthians 13", distractors: ["1 Corinthians 1", "1 Corinthians 7", "1 Corinthians 15"], explanation: "1 Corinthians 13 defines enduring love: 'Love is patient, love is kind...'" },
  { subcategory: "verses_teachings", difficulty: "medium", prompt: "How many qualities make up the Fruit of the Spirit listed in Galatians 5:22–23?", answer: "9 qualities", distractors: ["7 qualities", "10 qualities", "12 qualities"], explanation: "Love, joy, peace, patience, kindness, goodness, faithfulness, gentleness, and self-control." },
  { subcategory: "verses_teachings", difficulty: "medium", prompt: "In Ephesians 6, what piece of the Armor of God represents the Word of God?", answer: "The Sword of the Spirit", distractors: ["The Shield of Faith", "The Helmet of Salvation", "The Belt of Truth"], explanation: "Ephesians 6:17 calls the Word of God 'the sword of the Spirit'." },
  { subcategory: "verses_teachings", difficulty: "hard", prompt: "Which is the shortest verse in standard English translations of the Bible?", answer: "John 11:35 ('Jesus wept.')", distractors: ["1 Thessalonians 5:16", "Exodus 20:13", "Psalm 117:1"], explanation: "John 11:35 contains just two words in English: 'Jesus wept.'" },
  { subcategory: "verses_teachings", difficulty: "hard", prompt: "Which Psalm is the longest chapter in the entire Bible, with 176 verses?", answer: "Psalm 119", distractors: ["Psalm 150", "Psalm 78", "Psalm 136"], explanation: "Psalm 119 is an acrostic poem of 22 stanzas celebrating God's Word (176 verses)." },
  { subcategory: "new_testament", difficulty: "hard", prompt: "On which island was the Apostle John exiled when he received the Book of Revelation?", answer: "Patmos", distractors: ["Crete", "Cyprus", "Malta"], explanation: "Revelation 1:9 notes John was on the island of Patmos because of the word of God." },
  { subcategory: "old_testament", difficulty: "hard", prompt: "Which king of Judah became king at only 8 years old and rediscovered the Book of the Law in the Temple?", answer: "King Josiah", distractors: ["King Uzziah", "King Jehoshaphat", "King Asa"], explanation: "2 Kings 22 records Josiah ascending the throne at age eight and leading sweeping spiritual renewal." },
];
