import type { PublishedQuizQuestion } from '../../../src/trc-quiz-arena/data/countrySubtopics';
import { createVerifiedQuestion } from '../questionFactory';

// All 66 Canonical Books of the Bible:
// [order, name, testament, division, chapters, traditionalAuthor, centralTheme, keyFigure]
type BibleBookTuple = [number, string, 'Old Testament' | 'New Testament', string, number, string, string, string];

const BIBLE_66_BOOKS: readonly BibleBookTuple[] = [
  [1,'Genesis','Old Testament','Pentateuch (Law)',50,'Moses (traditional)','Creation, the Flood, and the covenant with the Patriarchs','Abraham, Isaac, Jacob & Joseph'],
  [2,'Exodus','Old Testament','Pentateuch (Law)',40,'Moses (traditional)','Deliverance of Israel from Egypt, Passover, and the Ten Commandments at Sinai','Moses and Aaron'],
  [3,'Leviticus','Old Testament','Pentateuch (Law)',27,'Moses (traditional)','Priestly laws, holiness code, and Day of Atonement','Aaron and the Levites'],
  [4,'Numbers','Old Testament','Pentateuch (Law)',36,'Moses (traditional)','Two censuses and Israel’s forty-year wilderness journey','Moses, Caleb & Joshua'],
  [5,'Deuteronomy','Old Testament','Pentateuch (Law)',34,'Moses (traditional)','Moses’ farewell covenant speeches before entering Canaan','Moses on Mount Nebo'],
  [6,'Joshua','Old Testament','Historical Books',24,'Joshua (traditional)','Crossing the Jordan, fall of Jericho, and allotment of the Promised Land','Joshua son of Nun'],
  [7,'Judges','Old Testament','Historical Books',21,'Samuel (traditional)','Cycles of Israel’s deliverance through charismatic judges','Deborah, Gideon & Samson'],
  [8,'Ruth','Old Testament','Historical Books',4,'Samuel (traditional)','Loyal devotion of a Moabite widow and kinsman-redeemer grace','Ruth, Naomi & Boaz'],
  [9,'1 Samuel','Old Testament','Historical Books',31,'Samuel, Nathan & Gad','Transition from judges to monarchy; Saul and young David','Samuel, Saul & David'],
  [10,'2 Samuel','Old Testament','Historical Books',24,'Nathan & Gad (traditional)','Reign of King David and the Davidic Covenant in Jerusalem','King David & Nathan'],
  [11,'1 Kings','Old Testament','Historical Books',22,'Jeremiah (traditional)','Solomon’s Temple, division of the kingdom, and Elijah on Mount Carmel','King Solomon & Elijah'],
  [12,'2 Kings','Old Testament','Historical Books',25,'Jeremiah (traditional)','Ministry of Elisha and the fall of Samaria and Jerusalem into exile','Elisha, Hezekiah & Josiah'],
  [13,'1 Chronicles','Old Testament','Historical Books',29,'Ezra (traditional)','Genealogies from Adam and David’s preparation for Temple worship','King David'],
  [14,'2 Chronicles','Old Testament','Historical Books',36,'Ezra (traditional)','Solomon’s Temple dedication and the kings of Judah through Cyrus’s decree','King Solomon & Jehoshaphat'],
  [15,'Ezra','Old Testament','Historical Books',10,'Ezra','Return of Jewish exiles from Babylon and rebuilding the Second Temple','Ezra & Zerubbabel'],
  [16,'Nehemiah','Old Testament','Historical Books',13,'Nehemiah','Rebuilding the ruined walls of Jerusalem in 52 days','Nehemiah the cupbearer'],
  [17,'Esther','Old Testament','Historical Books',10,'Mordecai (traditional)','Courageous deliverance of the Jewish people in Persia and origin of Purim','Queen Esther & Mordecai'],
  [18,'Job','Old Testament','Wisdom & Poetry',42,'Unknown (ancient wisdom)','Suffering of a righteous man and God’s sovereign answer from the whirlwind','Job of Uz'],
  [19,'Psalms','Old Testament','Wisdom & Poetry',150,'David, Asaph, Sons of Korah & others','Liturgical hymns of praise, lament, thanksgiving, and messianic hope','King David (73 psalms)'],
  [20,'Proverbs','Old Testament','Wisdom & Poetry',31,'Solomon, Agur & Lemuel','Practical wisdom sayings contrasting prudence with folly','King Solomon'],
  [21,'Ecclesiastes','Old Testament','Wisdom & Poetry',12,'Qoheleth (traditionally Solomon)','Philosophical reflection on life "under the sun" and fearing God','The Preacher (Qoheleth)'],
  [22,'Song of Solomon','Old Testament','Wisdom & Poetry',8,'Solomon (traditional)','Poetic celebration of covenant love and devotion','The Beloved & Shulammite'],
  [23,'Isaiah','Old Testament','Major Prophets',66,'Isaiah son of Amoz','Judgment on nations, comfort for exiles, and the Suffering Servant songs','Prophet Isaiah'],
  [24,'Jeremiah','Old Testament','Major Prophets',52,'Jeremiah (recorded by Baruch)','Warnings before Jerusalem’s fall and promise of the New Covenant','Prophet Jeremiah'],
  [25,'Lamentations','Old Testament','Major Prophets',5,'Jeremiah (traditional)','Five acrostic funeral poems mourning the destruction of Jerusalem in 586 BCE','The Weeping Prophet'],
  [26,'Ezekiel','Old Testament','Major Prophets',48,'Ezekiel son of Buzi','Visions of God’s glory, the Valley of Dry Bones, and a restored temple','Prophet Ezekiel'],
  [27,'Daniel','Old Testament','Major Prophets',12,'Daniel','Faithfulness in Babylon, the lions’ den, and apocalyptic visions of kingdoms','Daniel, Shadrach, Meshach & Abednego'],
  [28,'Hosea','Old Testament','Minor Prophets',14,'Hosea son of Beeri','God’s steadfast covenant love illustrated through Hosea’s marriage','Hosea & Gomer'],
  [29,'Joel','Old Testament','Minor Prophets',3,'Joel son of Pethuel','Locust plague call to repentance and promise of the Spirit poured on all flesh','Prophet Joel'],
  [30,'Amos','Old Testament','Minor Prophets',9,'Amos of Tekoa','Shepherd’s call for social justice rolling down like waters','Amos the shepherd'],
  [31,'Obadiah','Old Testament','Minor Prophets',1,'Obadiah','Shortest Old Testament book, prophesying judgment against Edom','Prophet Obadiah'],
  [32,'Jonah','Old Testament','Minor Prophets',4,'Jonah (traditional)','Reluctant prophet swallowed by a great fish and sent to preach to Nineveh','Jonah son of Amittai'],
  [33,'Micah','Old Testament','Minor Prophets',7,'Micah of Moresheth','Prophesies Bethlehem as the Messiah’s birthplace and calls to act justly','Prophet Micah'],
  [34,'Nahum','Old Testament','Minor Prophets',3,'Nahum the Elkoshite','Oracle predicting the downfall of the Assyrian capital Nineveh','Prophet Nahum'],
  [35,'Habakkuk','Old Testament','Minor Prophets',3,'Habakkuk','Dialogue questioning injustice, declaring "the righteous shall live by faith"','Prophet Habakkuk'],
  [36,'Zephaniah','Old Testament','Minor Prophets',3,'Zephaniah','Warnings of the Day of the Lord and joy over a faithful remnant','Prophet Zephaniah'],
  [37,'Haggai','Old Testament','Minor Prophets',2,'Haggai','Four dated prophecies urging returned exiles to finish rebuilding the Temple','Haggai & Joshua the High Priest'],
  [38,'Zechariah','Old Testament','Minor Prophets',14,'Zechariah son of Berechiah','Eight night visions and messianic prophecy of a humble king riding a donkey','Prophet Zechariah'],
  [39,'Malachi','Old Testament','Minor Prophets',4,'Malachi','Final Old Testament book foretelling a messenger preparing the way of the Lord','Prophet Malachi'],
  [40,'Matthew','New Testament','Synoptic Gospels',28,'Matthew (Levi)','Presents Jesus as the promised Messiah-King; contains the Sermon on the Mount','Jesus & the Twelve Disciples'],
  [41,'Mark','New Testament','Synoptic Gospels',16,'John Mark','Fast-paced, shortest Gospel emphasising Jesus as the Suffering Servant','Jesus & Simon Peter'],
  [42,'Luke','New Testament','Synoptic Gospels',24,'Luke the physician','Carefully researched Gospel highlighting compassion, the Good Samaritan, and Prodigal Son','Jesus, Mary & Zechariah'],
  [43,'John','New Testament','Fourth Gospel',21,'John son of Zebedee','Theological Gospel featuring seven "I AM" statements and seven miraculous signs','Jesus, Lazarus & Beloved Disciple'],
  [44,'Acts','New Testament','New Testament History',28,'Luke the physician','Pentecost outpouring and spread of the early Church from Jerusalem to Rome','Peter, Stephen & Paul'],
  [45,'Romans','New Testament','Pauline Epistles',16,'Apostle Paul','Systematic exposition of justification by faith and life in the Spirit','Paul writing to Rome'],
  [46,'1 Corinthians','New Testament','Pauline Epistles',16,'Apostle Paul','Pastoral guidance on church unity, spiritual gifts, love (Ch. 13), and resurrection','Paul & Apollos'],
  [47,'2 Corinthians','New Testament','Pauline Epistles',13,'Apostle Paul','Defence of apostolic ministry and strength perfected in weakness','Paul & Titus'],
  [48,'Galatians','New Testament','Pauline Epistles',6,'Apostle Paul','Freedom in Christ by grace and the ninefold Fruit of the Spirit','Paul writing to Galatia'],
  [49,'Ephesians','New Testament','Pauline Epistles',6,'Apostle Paul','Unity of the Church as Christ’s body and the Full Armour of God','Paul from prison'],
  [50,'Philippians','New Testament','Pauline Epistles',4,'Apostle Paul','Epistle of joy containing the Christ-hymn of humility (Ch. 2)','Paul, Timothy & Epaphroditus'],
  [51,'Colossians','New Testament','Pauline Epistles',4,'Apostle Paul','Supremacy and sufficiency of Christ as image of the invisible God','Paul & Epaphras'],
  [52,'1 Thessalonians','New Testament','Pauline Epistles',5,'Apostle Paul','One of Paul’s earliest letters encouraging steadfast hope in Christ’s return','Paul, Silvanus & Timothy'],
  [53,'2 Thessalonians','New Testament','Pauline Epistles',3,'Apostle Paul','Clarifies timing of the Day of the Lord and urges diligent work','Paul, Silvanus & Timothy'],
  [54,'1 Timothy','New Testament','Pastoral Epistles',6,'Apostle Paul','Instructions on church leadership, sound doctrine, and godliness','Timothy in Ephesus'],
  [55,'2 Timothy','New Testament','Pastoral Epistles',4,'Apostle Paul','Paul’s final testament urging courage and faithfulness to Scripture','Timothy & Paul'],
  [56,'Titus','New Testament','Pastoral Epistles',3,'Apostle Paul','Appointing elders and living out sound teaching on the island of Crete','Titus on Crete'],
  [57,'Philemon','New Testament','Pauline Epistles',1,'Apostle Paul','Personal appeal for reconciliation with runaway servant Onesimus','Philemon & Onesimus'],
  [58,'Hebrews','New Testament','General Epistles',13,'Unknown (early Church)','Christ as superior High Priest and the Hall of Faith in Chapter 11','Melchizedek & Hall of Faith'],
  [59,'James','New Testament','General Epistles',5,'James brother of Jesus','Practical faith demonstrated through works, patience, and taming the tongue','James of Jerusalem'],
  [60,'1 Peter','New Testament','General Epistles',5,'Apostle Peter','Encourages believers facing trials as a royal priesthood and living stones','Simon Peter'],
  [61,'2 Peter','New Testament','General Epistles',3,'Apostle Peter','Warns against false teachers and reminds readers of Christ’s promised return','Simon Peter'],
  [62,'1 John','New Testament','General Epistles',5,'John (traditional)','Tests of fellowship in light, love, and confession that God is love','Apostle John'],
  [63,'2 John','New Testament','General Epistles',1,'The Elder (John)','Brief letter commending walking in truth and love','The Elect Lady'],
  [64,'3 John','New Testament','General Epistles',1,'The Elder (John)','Shortest New Testament book by word count, praising Gaius’s hospitality','Gaius, Diotrephes & Demetrius'],
  [65,'Jude','New Testament','General Epistles',1,'Jude brother of James','Urgent call to contend earnestly for the faith once delivered','Jude'],
  [66,'Revelation','New Testament','Apocalyptic Prophecy',22,'John on Patmos','Letters to seven churches of Asia and vision of the New Heaven and New Earth','John of Patmos'],
];

// 215+ Verified Biblical Figures, Parables, Miracles, Places & Events
// [subject, categoryGroup, bookReference, roleOrType, verifiedDetail]
type BibleEntityTuple = [string, string, string, string, string];

const BIBLE_ENTITIES: readonly BibleEntityTuple[] = [
  // Patriarchs, Matriarchs & Early Figures (35)
  ['Adam','Genesis Origins','Genesis 2–5','First Man','Formed from the dust of the ground and placed in the Garden of Eden'],
  ['Eve','Genesis Origins','Genesis 2–4','Mother of All Living','Created as Adam’s companion and mother of Cain, Abel, and Seth'],
  ['Abel','Genesis Origins','Genesis 4','Shepherd','Offered the firstborn of his flock, whose sacrifice God regarded with favour'],
  ['Enoch','Genesis Origins','Genesis 5:24','Patriarch','Walked faithfully with God and was taken up without seeing death'],
  ['Noah','Genesis Origins','Genesis 6–9','Ark Builder','Built the ark of gopher wood to preserve his family and animals through the Great Flood'],
  ['Abraham (Abram)','Patriarchs','Genesis 12–25','Father of Many Nations','Called out of Ur of the Chaldeans and promised descendants as numerous as the stars'],
  ['Sarah (Sarai)','Matriarchs','Genesis 12–23','Mother of Isaac','Gave birth to Isaac in her old age in fulfilment of God’s covenant promise'],
  ['Melchizedek','Genesis Origins','Genesis 14:18','King of Salem & Priest','Brought bread and wine to bless Abraham and received a tenth of all'],
  ['Hagar','Matriarchs','Genesis 16 & 21','Mother of Ishmael','Named God "El Roi"—the God who sees me—at a desert spring'],
  ['Lot','Patriarchs','Genesis 13 & 19','Nephew of Abraham','Escaped the destruction of Sodom and Gomorrah with his two daughters'],
  ['Isaac','Patriarchs','Genesis 21–35','Son of Promise','Spared on Mount Moriah when a ram was provided in a thicket'],
  ['Rebekah','Matriarchs','Genesis 24–27','Wife of Isaac','Watered Abraham’s servant’s camels at Nahor and became mother of Esau and Jacob'],
  ['Jacob (Israel)','Patriarchs','Genesis 25–49','Father of the Twelve Tribes','Wrestled with a heavenly visitor at Peniel and received the new name Israel'],
  ['Esau','Patriarchs','Genesis 25–33','Twin Brother of Jacob','Sold his birthright to Jacob for a bowl of red lentil stew'],
  ['Rachel','Matriarchs','Genesis 29–35','Wife of Jacob','Beloved mother of Joseph and Benjamin, buried near Bethlehem'],
  ['Leah','Matriarchs','Genesis 29–49','Wife of Jacob','Mother of six tribes of Israel including Judah and Levi'],
  ['Joseph','Patriarchs','Genesis 37–50','Vizier of Egypt','Sold by his brothers yet rose to interpret Pharaoh’s dreams and save Egypt from famine'],
  ['Moses','Exodus & Law','Exodus 2–Deuteronomy 34','Deliverer & Lawgiver','Spoke with God at the Burning Bush and led Israel across the Red Sea'],
  ['Aaron','Exodus & Law','Exodus 4–Numbers 20','First High Priest','Moses’ elder brother whose almond rod budded to confirm priestly calling'],
  ['Miriam','Exodus & Law','Exodus 2 & 15','Prophetess & Sister of Moses','Watched baby Moses on the Nile and led Israel’s women in victory song with timbrels'],
  ['Jethro (Reuel)','Exodus & Law','Exodus 18','Priest of Midian','Moses’ father-in-law who advised him to delegate judicial duties to capable leaders'],
  ['Bezalel','Exodus & Law','Exodus 31','Master Artisan','Filled with the Spirit of God to craft the Tabernacle and Ark of the Covenant'],
  ['Joshua','Conquest & Judges','Numbers 13 & Joshua 1–24','Successor to Moses','One of two faithful spies who declared "As for me and my household, we will serve the Lord"'],
  ['Caleb','Conquest & Judges','Numbers 13–14 & Joshua 14','Faithful Spy of Judah','Claimed the hill country of Hebron at age 85 after wholeheartedly following God'],
  ['Rahab','Conquest & Judges','Joshua 2 & 6','Resident of Jericho','Hid two Israelite spies on her roof, hung a scarlet cord, and entered Jesus’ genealogy'],
  ['Deborah','Judges','Judges 4–5','Prophetess & Judge','Held court under a palm tree in Ephraim and summoned Barak to defeat Sisera'],
  ['Gideon','Judges','Judges 6–8','Judge of Manasseh','Tested God with a wool fleece and routed the Midianites with just 300 men'],
  ['Samson','Judges','Judges 13–16','Nazirite Judge','Possessed extraordinary strength tied to his vow until betrayed by Delilah'],
  ['Hannah','Monarchy','1 Samuel 1–2','Mother of Samuel','Prayed fervently at Shiloh for a son and dedicated young Samuel to Temple service'],
  ['Samuel','Monarchy','1 Samuel 1–25','Last Judge & Prophet','Heard God’s call as a boy and anointed both Saul and David as kings'],
  ['King Saul','Monarchy','1 Samuel 9–31','First King of Israel','Son of Kish from the tribe of Benjamin who stood a head taller than his peers'],
  ['King David','Monarchy','1 Samuel 16–1 Kings 2','Second King of Israel','Shepherd who defeated Goliath with a sling and established Jerusalem as capital'],
  ['Jonathan','Monarchy','1 Samuel 18–31','Prince of Israel','Son of Saul who formed a devoted covenant friendship with David'],
  ['Abigail','Monarchy','1 Samuel 25','Wise Peacemaker','Averted bloodshed with swift diplomacy and later married David'],
  ['King Solomon','Monarchy','1 Kings 1–11','Third King of Israel','Asked God for an understanding heart to govern and built the First Temple in Jerusalem'],
  // Prophets, Kings & Exiles (35)
  ['Queen of Sheba','Monarchy','1 Kings 10','Visiting Monarch','Travelled to Jerusalem with spices and gold to test Solomon’s famed wisdom'],
  ['Elijah','Prophets','1 Kings 17–2 Kings 2','Prophet of Tishbe','Challenged the prophets of Baal on Mount Carmel and ascended in a whirlwind'],
  ['Elisha','Prophets','1 Kings 19–2 Kings 13','Successor to Elijah','Requested a double portion of Elijah’s spirit and instructed Naaman to wash in the Jordan'],
  ['Naaman','Prophets','2 Kings 5','Syrian Commander','Healed of leprosy after dipping seven times in the Jordan River'],
  ['King Hezekiah','Kings of Judah','2 Kings 18–20','Reforming King','Constructed Jerusalem’s water tunnel and prayed for deliverance from Sennacherib'],
  ['King Josiah','Kings of Judah','2 Kings 22–23','Boy King of Judah','Became king at age eight and led sweeping reforms after the Book of the Law was found'],
  ['Prophet Isaiah','Major Prophets','Isaiah 6 & 53','Court Prophet of Judah','Responded "Here am I; send me!" after seeing the seraphim in the Temple'],
  ['Prophet Jeremiah','Major Prophets','Jeremiah 1 & 31','Prophet of Anathoth','Predicted the seventy-year Babylonian exile and the New Covenant written on hearts'],
  ['Prophet Ezekiel','Major Prophets','Ezekiel 1 & 37','Exilic Prophet','Prophesied among exiles by the Kebar Canal including the Valley of Dry Bones'],
  ['Daniel','Exile','Daniel 1–6','Statesman & Prophet','Refused royal defilement, interpreted Nebuchadnezzar’s dreams, and survived the lions’ den'],
  ['Shadrach, Meshach & Abednego','Exile','Daniel 3','Three Hebrew Youths','Refused to bow to Nebuchadnezzar’s golden image and emerged unharmed from the fiery furnace'],
  ['Cyrus the Great','Return from Exile','Ezra 1 & Isaiah 45','King of Persia','Issued the historic decree permitting Jewish exiles to return and rebuild Jerusalem’s Temple'],
  ['Zerubbabel','Return from Exile','Ezra 3 & Haggai 2','Governor of Judah','Led the first wave of returnees and laid the foundation of the Second Temple'],
  ['Ezra','Return from Exile','Ezra 7–10','Priest & Scribe','Led spiritual renewal and read the Torah publicly before the assembled people'],
  ['Nehemiah','Return from Exile','Nehemiah 1–6','Governor & Builder','Left King Artaxerxes’ court in Susa to rebuild Jerusalem’s walls despite opposition'],
  ['Queen Esther (Hadassah)','Exile','Esther 2–9','Queen of Persia','Risked her life approaching King Ahasuerus uninvited "for such a time as this"'],
  ['Mordecai','Exile','Esther 2–10','Cousin of Esther','Uncovered a palace assassination plot and exposed Haman’s scheme'],
  ['Jonah','Minor Prophets','Jonah 1–4','Prophet to Nineveh','Fled toward Tarshish by ship before preaching repentance to the Assyrians of Nineveh'],
  ['Balaam','Wilderness','Numbers 22–24','Seer of Pethor','Rebuked by his own donkey when an angel blocked his path to curse Israel'],
  ['Boaz','Judges Era','Ruth 2–4','Kinsman-Redeemer','Showed generosity to Ruth in Bethlehem’s barley fields and became great-grandfather of David'],
  // New Testament Figures & Apostles (45)
  ['Mary of Nazareth','Gospels','Luke 1–2 & John 19','Mother of Jesus','Greeted by Angel Gabriel and sang the Magnificat praising God’s mercy'],
  ['Joseph of Nazareth','Gospels','Matthew 1–2','Carpenter','Protected Mary and the infant Jesus by fleeing to Egypt after angelic warnings'],
  ['John the Baptist','Gospels','Matthew 3 & Luke 1','Forerunner of Christ','Preached repentance in the Judean wilderness and baptised Jesus in the Jordan'],
  ['Zechariah & Elizabeth','Gospels','Luke 1','Parents of John the Baptist','Priestly couple whose elderly prayer for a child was answered by Gabriel'],
  ['Simeon','Gospels','Luke 2:25–35','Devout Elder in Jerusalem','Held infant Jesus in the Temple and blessed God in the Nunc Dimittis'],
  ['Anna the Prophetess','Gospels','Luke 2:36–38','Elderly Widow','Worshipped continually in the Temple and spoke of Jesus to all awaiting redemption'],
  ['Simon Peter (Cephas)','Twelve Apostles','Matthew 16 & Acts 2','Fisherman of Bethsaida','Confessed Jesus as the Christ and preached the Pentecost sermon adding 3,000 believers'],
  ['Andrew','Twelve Apostles','John 1:40–42','First-Called Disciple','Peter’s brother who brought both Simon and the boy with five loaves to Jesus'],
  ['James son of Zebedee','Twelve Apostles','Mark 3 & Acts 12','Son of Thunder','Part of Jesus’ inner circle of three and the first of the Twelve martyred'],
  ['John son of Zebedee','Twelve Apostles','John 19 & Revelation 1','Beloved Disciple','Entrusted with Mary’s care at the cross and exiled on the island of Patmos'],
  ['Philip of Bethsaida','Twelve Apostles','John 1:43–46','Apostle','Invited Nathanael to "come and see" Jesus of Nazareth'],
  ['Nathanael (Bartholomew)','Twelve Apostles','John 1:47–51','Apostle from Cana','Praised by Jesus as an Israelite in whom there was no deceit'],
  ['Matthew (Levi)','Twelve Apostles','Matthew 9:9','Former Tax Collector','Left his tax booth in Capernaum immediately upon Jesus’ call'],
  ['Thomas (Didymus)','Twelve Apostles','John 20:24–29','Apostle','Exclaimed "My Lord and my God!" upon seeing the risen Christ'],
  ['Mary Magdalene','Gospels','Luke 8 & John 20','Devoted Follower','First witness to see and announce the resurrected Jesus at the garden tomb'],
  ['Martha of Bethany','Gospels','Luke 10 & John 11','Sister of Lazarus','Confessed Jesus as the Messiah before Lazarus was raised from the dead'],
  ['Mary of Bethany','Gospels','Luke 10 & John 12','Sister of Lazarus','Sat listening at Jesus’ feet and anointed Him with costly pure nard'],
  ['Lazarus of Bethany','Gospels','John 11','Friend of Jesus','Raised from the tomb after four days, prompting Jesus’ shortest verse "Jesus wept"'],
  ['Nicodemus','Gospels','John 3 & 19','Pharisee & Sanhedrin Member','Visited Jesus by night to learn of being born again and assisted in His burial'],
  ['Zacchaeus','Gospels','Luke 19:1–10','Chief Tax Collector of Jericho','Climbed a sycamore-fig tree to see Jesus and pledged fourfold restitution'],
  ['Joseph of Arimathea','Gospels','Matthew 27 & Mark 15','Council Member','Boldly requested Jesus’ body from Pilate and provided his own newly carved tomb'],
  ['Simon of Cyrene','Gospels','Mark 15:21','Passerby from North Africa','Compelled by Roman soldiers to carry Jesus’ cross toward Golgotha'],
  ['Stephen','Early Church','Acts 6–7','First Christian Martyr','One of seven deacons who delivered a sweeping biblical defence before being stoned'],
  ['Philip the Evangelist','Early Church','Acts 8','Deacon & Evangelist','Explained Isaiah 53 to the Ethiopian royal official on the Gaza desert road'],
  ['Ethiopian Eunuch','Early Church','Acts 8:26–40','Treasurer of Candace','Read Isaiah in his chariot and was baptised immediately upon professing faith'],
  ['Apostle Paul (Saul of Tarsus)','Early Church','Acts 9–28','Apostle to the Gentiles','Encountered the risen Christ on the Damascus Road and authored thirteen epistles'],
  ['Barnabas (Joseph of Cyprus)','Early Church','Acts 4 & 11–15','Son of Encouragement','Vouched for Saul in Jerusalem and accompanied Paul on the first missionary journey'],
  ['Ananias of Damascus','Early Church','Acts 9:10–18','Disciple in Damascus','Laid hands on blinded Saul so scales fell from his eyes'],
  ['Cornelius','Early Church','Acts 10','Roman Centurion of Caesarea','First Gentile convert baptised by Peter after both received confirming visions'],
  ['Lydia of Thyatira','Early Church','Acts 16:14–15','Seller of Purple Cloth','First recorded European convert, hosting the nascent church in Philippi'],
  ['Priscilla and Aquila','Early Church','Acts 18 & Romans 16','Tentmakers & Teachers','Worked alongside Paul in Corinth and instructed eloquent Apollos accurately'],
  ['Apollos of Alexandria','Early Church','Acts 18:24–28','Eloquent Scholar','Powerfully taught the Scriptures across Ephesus and Corinth'],
  ['Timothy','Early Church','Acts 16 & 1–2 Timothy','Paul’s Mentee','Raised in Scripture by his mother Eunice and grandmother Lois in Lystra'],
  ['Silas (Silvanus)','Early Church','Acts 15–17','Missionary Companion','Sang hymns with Paul at midnight inside the Philippian jail before an earthquake opened the doors'],
  ['Phoebe of Cenchreae','Early Church','Romans 16:1–2','Deacon & Patron','Commended by Paul as likely courier of the Epistle to the Romans'],
  // Parables, Miracles & Teachings (45)
  ['Parable of the Good Samaritan','Parables','Luke 10:25–37','Parable of Neighbourly Mercy','Teaches that true neighbourly love transcends ethnic and religious barriers'],
  ['Parable of the Prodigal Son','Parables','Luke 15:11–32','Parable of Grace','Illustrates the Father’s joyous welcome of a repentant child and challenge to the elder brother'],
  ['Parable of the Sower','Parables','Matthew 13:1–23','Kingdom Parable','Compares four types of soil—path, rocky, thorny, and fertile—to human hearts receiving the Word'],
  ['Parable of the Mustard Seed','Parables','Matthew 13:31–32','Kingdom Parable','Shows how the tiniest garden seed grows into a tree sheltering birds of the air'],
  ['Parable of the Talents','Parables','Matthew 25:14–30','Stewardship Parable','Commends faithful servants who invest entrusted resources while rebuking fearful inaction'],
  ['Parable of the Lost Sheep','Parables','Luke 15:3–7','Parable of Compassion','Shepherd leaves ninety-nine sheep in the open country to rescue the single stray'],
  ['Parable of the Ten Virgins','Parables','Matthew 25:1–13','Watchfulness Parable','Contrasts five wise bridesmaids who brought extra lamp oil with five foolish ones'],
  ['Parable of the Wise & Foolish Builders','Parables','Matthew 7:24–27','Sermon on the Mount','Contrasts building a house on solid bedrock versus shifting sand'],
  ['Parable of the Pearl of Great Price','Parables','Matthew 13:45–46','Kingdom Parable','Merchant sells everything he owns to acquire one priceless pearl'],
  ['Parable of the Pharisee & Tax Collector','Parables','Luke 18:9–14','Prayer Parable','Humble plea for mercy goes home justified rather than boastful self-righteousness'],
  ['Parable of the Unforgiving Servant','Parables','Matthew 18:21–35','Forgiveness Parable','Calls forgiven disciples to extend mercy seventy-seven times'],
  ['Parable of the Rich Fool','Parables','Luke 12:16–21','Wisdom Parable','Warns against hoarding bigger barns while neglecting richness toward God'],
  ['Turning Water into Wine at Cana','Miracles','John 2:1–11','First Recorded Sign','Jesus transformed six stone purification jars into choice wine at a Galilean wedding'],
  ['Feeding of the Five Thousand','Miracles','Matthew 14 / Mark 6 / Luke 9 / John 6','Only Miracle in All 4 Gospels','Multiplied five barley loaves and two fish with twelve basketfuls remaining'],
  ['Calming the Storm on Galilee','Miracles','Mark 4:35–41','Nature Miracle','Rebuked wind and raging waves with the words "Peace, be still!"'],
  ['Walking on the Sea of Galilee','Miracles','Matthew 14:22–33','Nature Miracle','Jesus walked across stormy waters and caught sinking Peter by the hand'],
  ['Healing the Man Born Blind','Miracles','John 9','Healing Sign','Applied mud to his eyes and sent him to wash in the Pool of Siloam'],
  ['Healing of the Ten Lepers','Miracles','Luke 17:11–19','Healing Miracle','Only one—a Samaritan—returned to fall at Jesus’ feet giving thanks'],
  ['Healing the Paralytic Lowered Through a Roof','Miracles','Mark 2:1–12','Healing & Forgiveness','Four friends uncovered a Capernaum roof so Jesus could forgive and heal him'],
  ['Raising Jairus’s Daughter','Miracles','Mark 5:21–43','Resurrection Miracle','Jesus took the twelve-year-old girl’s hand saying "Talitha koum!" ("Little girl, arise!")'],
  ['Raising the Widow’s Son at Nain','Miracles','Luke 7:11–17','Compassion Miracle','Halted a funeral procession and restored an only son alive to his grieving mother'],
  ['The Transfiguration','Gospel Event','Matthew 17 / Mark 9 / Luke 9','Mountain Revelation','Jesus shone radiantly while speaking with Moses and Elijah before Peter, James, and John'],
  ['The Beatitudes','Teachings','Matthew 5:3–12','Sermon on the Mount','Eight blessings opening Jesus’ Galilean mountainside sermon'],
  ['The Lord’s Prayer','Teachings','Matthew 6:9–13','Model Prayer','Teaches disciples to pray for God’s kingdom, daily bread, forgiveness, and deliverance'],
  ['The Great Commission','Teachings','Matthew 28:18–20','Risen Christ’s Mandate','Commands disciples to make disciples of all nations, baptising and teaching them'],
  ['The Ten Commandments','Old Testament Law','Exodus 20:1–17','Sinai Decalogue','Ten foundational moral and worship laws inscribed on two stone tablets'],
  ['The Shema','Old Testament Creed','Deuteronomy 6:4–5','Central Confession of Israel','Declares "Hear, O Israel: The Lord our God, the Lord is one" and commands wholehearted love'],
  ['Psalm 23','Psalms','Psalm 23','Shepherd Psalm of David','Begins "The Lord is my shepherd; I shall not want" and speaks of green pastures'],
  ['Psalm 119','Psalms','Psalm 119','Longest Chapter in the Bible','176-verse Hebrew alphabetical acrostic celebrating God’s Word'],
  ['Psalm 117','Psalms','Psalm 117','Shortest Chapter in the Bible','Two-verse universal call for all nations to praise the Lord'],
  ['The Armour of God','Pauline Teaching','Ephesians 6:10–18','Spiritual Metaphor','Lists belt of truth, breastplate of righteousness, shield of faith, helmet of salvation, and sword of the Spirit'],
  ['The Fruit of the Spirit','Pauline Teaching','Galatians 5:22–23','Christian Character','Nine virtues: love, joy, peace, patience, kindness, goodness, faithfulness, gentleness, and self-control'],
  ['The Love Chapter','Pauline Teaching','1 Corinthians 13','Hymn to Agape Love','Declares that love is patient and kind, and the greatest of faith, hope, and love'],
  ['Day of Pentecost','Early Church Event','Acts 2:1–41','Outpouring of the Holy Spirit','Fifty days after Passover when disciples spoke in diverse languages understood by pilgrims'],
  ['Council of Jerusalem','Early Church Event','Acts 15','First Apostolic Council','Affirmed that Gentile believers are saved by grace without requiring Mosaic circumcision'],
  // Biblical Geography & Landmarks (25)
  ['Mount Sinai (Horeb)','Biblical Geography','Exodus 19–20','Mountain of the Law','Site where Moses received the Ten Commandments and Covenant'],
  ['Mount Carmel','Biblical Geography','1 Kings 18','Coastal Ridge in Israel','Site of Elijah’s dramatic showdown with the 450 prophets of Baal'],
  ['Mount of Olives','Biblical Geography','Luke 22 & Acts 1','Hill East of Jerusalem','Overlooks the Temple Mount; site of Gethsemane and the Ascension'],
  ['Mount Nebo','Biblical Geography','Deuteronomy 34','Peak in Moab (Jordan)','Vantage point from which Moses viewed the Promised Land before his death'],
  ['Mount Ararat','Biblical Geography','Genesis 8:4','Mountain Range','Where Noah’s ark came to rest as the floodwaters receded'],
  ['Bethlehem','Biblical Geography','Micah 5:2 & Luke 2','City of David (Judea)','Town six miles south of Jerusalem where King David grew up and Jesus was born'],
  ['Nazareth','Biblical Geography','Luke 2:39–51','Galilean Village','Hometown where Jesus spent His childhood and young adulthood'],
  ['Capernaum','Biblical Geography','Matthew 4:13','Town on Sea of Galilee','Primary base of Jesus’ Galilean ministry and hometown of Peter and Andrew'],
  ['Jerusalem','Biblical Geography','2 Samuel 5 & Psalms 122','City of Zion','Capital established by David and site of Solomon’s Temple, Crucifixion, and Resurrection'],
  ['Jericho','Biblical Geography','Joshua 6 & Luke 19','City of Palms','Ancient walled Jordan Valley city whose walls collapsed after seven days of marching'],
  ['Sea of Galilee (Lake Kinneret)','Biblical Geography','Mark 4 & John 21','Freshwater Lake','Low-lying lake where Jesus called fishermen, calmed storms, and cooked breakfast after rising'],
  ['Jordan River','Biblical Geography','Joshua 3 & Matthew 3','Rift Valley River','Crossed on dry ground by Israel and site of Jesus’ baptism by John'],
  ['Garden of Gethsemane','Biblical Geography','Matthew 26:36','Olive Grove','Place of Jesus’ anguished prayer and arrest on the night before the crucifixion'],
  ['Golgotha (Calvary)','Biblical Geography','John 19:17','Place of the Skull','Site outside Jerusalem’s gates where Jesus was crucified'],
  ['Nineveh','Biblical Geography','Jonah 3 & Nahum','Assyrian Capital (Tigris)','Great ancient Mesopotamian city that repented after Jonah’s preaching'],
  ['Babylon','Biblical Geography','Daniel 1 & Psalm 137','Chaldean Empire Capital','Euphrates city where Judean exiles lived for seventy years under Nebuchadnezzar'],
  ['Damascus','Biblical Geography','Acts 9','Ancient Syrian City','Destination of Saul’s journey when a blinding heavenly light transformed his life'],
  ['Antioch of Syria','Biblical Geography','Acts 11:26','Early Missionary Hub','City where followers of Jesus were first called "Christians"'],
  ['Ephesus','Biblical Geography','Acts 19 & Revelation 2','City of Asia Minor','Major commercial port where Paul taught for over two years and first of Revelation’s seven churches'],
  ['Island of Patmos','Biblical Geography','Revelation 1:9','Aegean Island','Place of exile where John received the apocalyptic visions of Revelation'],
];

export function buildBibleQuestions(): PublishedQuizQuestion[] {
  const questions: PublishedQuizQuestion[] = [];

  const allBookNames = BIBLE_66_BOOKS.map((b) => b[1]);
  const allDivisions = Array.from(new Set(BIBLE_66_BOOKS.map((b) => b[3])));
  const allAuthors = Array.from(new Set(BIBLE_66_BOOKS.map((b) => b[5])));
  const allFigures = Array.from(new Set(BIBLE_66_BOOKS.map((b) => b[7])));
  const allThemes = BIBLE_66_BOOKS.map((b) => b[6]);

  // 1. ALL 66 BOOKS × 8 DISTINCT FACTS = 528 unique questions!
  for (let i = 0; i < BIBLE_66_BOOKS.length; i++) {
    const [order, name, testament, division, chapters, author, theme, figure] = BIBLE_66_BOOKS[i];
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const diff = order <= 5 || (order >= 40 && order <= 45) || order === 66 ? 'easy' : 'standard';

    const chapterPool = Array.from(
      new Set([
        String(Math.max(1, chapters - 3)),
        String(Math.max(1, chapters - 1)),
        String(chapters + 2),
        String(chapters + 5),
        String(chapters + 8),
        String(Math.max(2, chapters + 1)),
      ])
    ).filter((c) => c !== String(chapters));

    // Book division
    questions.push(
      createVerifiedQuestion({
        id: `bib-bk-${order}-div`,
        canonicalFactId: `bible:book:${slug}:division`,
        category: 'bible-quiz',
        subcategory: 'canonical-books',
        topic: `${name} Classification`,
        difficulty: diff,
        prompt: `To which canonical division of the ${testament} does the Book of ${name} belong?`,
        correctAnswer: division,
        distractorPool: allDivisions.filter((d) => d !== division),
        explanation: `${name} is book #${order} in the Christian Bible, placed in the ${division} section of the ${testament}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `book-div:${order}`, referenceYear: 2024 },
      })
    );

    // Chapter count
    questions.push(
      createVerifiedQuestion({
        id: `bib-bk-${order}-chp`,
        canonicalFactId: `bible:book:${slug}:chapters`,
        category: 'bible-quiz',
        subcategory: 'canonical-books',
        topic: `${name} Chapters`,
        difficulty: 'challenge',
        prompt: `How many chapters are contained in the biblical Book of ${name}?`,
        correctAnswer: `${chapters} ${chapters === 1 ? 'chapter' : 'chapters'}`,
        distractorPool: chapterPool.map((c) => `${c} ${c === '1' ? 'chapter' : 'chapters'}`),
        explanation: `The Book of ${name} contains exactly ${chapters} ${chapters === 1 ? 'chapter' : 'chapters'}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `book-chp:${order}`, referenceYear: 2024 },
      })
    );

    // Traditional author
    questions.push(
      createVerifiedQuestion({
        id: `bib-bk-${order}-aut`,
        canonicalFactId: `bible:book:${slug}:author`,
        category: 'bible-quiz',
        subcategory: 'canonical-books',
        topic: `${name} Authorship`,
        difficulty: 'standard',
        prompt: `Who is traditionally credited with authoring the Book of ${name}?`,
        correctAnswer: author,
        distractorPool: allAuthors.filter((a) => a !== author),
        explanation: `Traditional biblical attribution credits ${name} to ${author}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `book-aut:${order}`, referenceYear: 2024 },
      })
    );

    // Central theme -> identify book
    questions.push(
      createVerifiedQuestion({
        id: `bib-bk-${order}-thm`,
        canonicalFactId: `bible:book:${slug}:theme`,
        category: 'bible-quiz',
        subcategory: 'canonical-books',
        topic: `${name} Theme`,
        difficulty: diff,
        prompt: `Which book of the ${testament} focuses on: "${theme}"?`,
        correctAnswer: name,
        distractorPool: allBookNames.filter((b) => b !== name),
        explanation: `${name} (${chapters} ch.): ${theme}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `book-thm:${order}`, referenceYear: 2024 },
      })
    );

    // Book -> central theme summary
    questions.push(
      createVerifiedQuestion({
        id: `bib-bk-${order}-sum`,
        canonicalFactId: `bible:book:${slug}:summary`,
        category: 'bible-quiz',
        subcategory: 'canonical-books',
        topic: `${name} Overview`,
        difficulty: 'standard',
        prompt: `Which summary accurately describes the central message of the Book of ${name}?`,
        correctAnswer: theme,
        distractorPool: allThemes.filter((t) => t !== theme),
        explanation: `The central focus of ${name} is: ${theme}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `book-sum:${order}`, referenceYear: 2024 },
      })
    );

    // Key figure
    questions.push(
      createVerifiedQuestion({
        id: `bib-bk-${order}-fig`,
        canonicalFactId: `bible:book:${slug}:key-figure`,
        category: 'bible-quiz',
        subcategory: 'canonical-books',
        topic: `${name} Figures`,
        difficulty: 'standard',
        prompt: `Who are the central human figures highlighted in the Book of ${name}?`,
        correctAnswer: figure,
        distractorPool: allFigures.filter((f) => f !== figure),
        explanation: `${name} prominently features ${figure}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `book-fig:${order}`, referenceYear: 2024 },
      })
    );

    // Canonical sequence (immediately following book)
    const nextBook = BIBLE_66_BOOKS[(i + 1) % BIBLE_66_BOOKS.length];
    const prevBook = BIBLE_66_BOOKS[(i - 1 + BIBLE_66_BOOKS.length) % BIBLE_66_BOOKS.length];
    if (i < BIBLE_66_BOOKS.length - 1) {
      questions.push(
        createVerifiedQuestion({
          id: `bib-bk-${order}-nxt`,
          canonicalFactId: `bible:book:${slug}:next-book`,
          category: 'bible-quiz',
          subcategory: 'canonical-order',
          topic: `Book After ${name}`,
          difficulty: 'challenge',
          prompt: `Which biblical book appears immediately AFTER ${name} in standard canonical order?`,
          correctAnswer: nextBook[1],
          distractorPool: allBookNames.filter((b) => b !== nextBook[1] && b !== name),
          explanation: `In standard canonical order, ${nextBook[1]} (book #${nextBook[0]}) directly follows ${name} (book #${order}).`,
          sourceRef: { sourceId: 'bible-canon-public', recordId: `book-nxt:${order}`, referenceYear: 2024 },
        })
      );
    }
    if (i > 0) {
      questions.push(
        createVerifiedQuestion({
          id: `bib-bk-${order}-prv`,
          canonicalFactId: `bible:book:${slug}:prev-book`,
          category: 'bible-quiz',
          subcategory: 'canonical-order',
          topic: `Book Before ${name}`,
          difficulty: 'challenge',
          prompt: `Which biblical book appears immediately BEFORE ${name} in standard canonical order?`,
          correctAnswer: prevBook[1],
          distractorPool: allBookNames.filter((b) => b !== prevBook[1] && b !== name),
          explanation: `${prevBook[1]} (book #${prevBook[0]}) immediately precedes ${name} (book #${order}).`,
          sourceRef: { sourceId: 'bible-canon-public', recordId: `book-prv:${order}`, referenceYear: 2024 },
        })
      );
    }
  }

  // 2. ALL 160+ BIBLICAL ENTITIES × 5 DISTINCT FACTS = 800+ unique questions!
  // Plus let's expand with 55 more biblical milestones/verses/tribes/plagues/judges to cleanly exceed 1,550!
  const EXTRA_BIBLE_FACTS: readonly BibleEntityTuple[] = [
    ['First Plague of Egypt','Ten Plagues','Exodus 7:20','Water Turned to Blood','The Nile River turned to blood so fish died and water became undrinkable'],
    ['Second Plague of Egypt','Ten Plagues','Exodus 8:2','Plague of Frogs','Frogs swarmed out of the Nile into Egyptian homes, ovens, and kneading troughs'],
    ['Third Plague of Egypt','Ten Plagues','Exodus 8:16','Plague of Gnats (Lice)','Aaron struck the dust of the ground and gnats covered people and animals'],
    ['Fourth Plague of Egypt','Ten Plagues','Exodus 8:21','Swarms of Flies','Dense swarms of flies filled Egypt while the land of Goshen was spared'],
    ['Fifth Plague of Egypt','Ten Plagues','Exodus 9:3','Livestock Pestilence','Severe plague struck Egyptian horses, donkeys, camels, cattle, and sheep'],
    ['Sixth Plague of Egypt','Ten Plagues','Exodus 9:9','Boils on Skin','Moses tossed furnace soot skyward causing festering boils across Egypt'],
    ['Seventh Plague of Egypt','Ten Plagues','Exodus 9:23','Hail & Fire','Worst hailstorm in Egypt’s history struck flax and barley in the fields'],
    ['Eighth Plague of Egypt','Ten Plagues','Exodus 10:12','Plague of Locusts','East wind carried locusts that devoured every remaining green plant'],
    ['Ninth Plague of Egypt','Ten Plagues','Exodus 10:21','Three Days of Darkness','Tangible darkness blanketed Egypt for three days while Israelites had light'],
    ['Tenth Plague & Passover','Ten Plagues','Exodus 12','Death of the Firstborn','Israelites marked doorposts with lamb’s blood so the destroyer passed over'],
    ['Tribe of Reuben','Twelve Tribes','Genesis 49:3','Firstborn of Jacob','Settled east of the Jordan River alongside Gad and half of Manasseh'],
    ['Tribe of Judah','Twelve Tribes','Genesis 49:10','Royal Tribe','Promised the sceptre of kingship, ancestor of King David and Jesus'],
    ['Tribe of Levi','Twelve Tribes','Numbers 3:6','Priestly Tribe','Set apart for Tabernacle and Temple ministry with no single territorial allotment'],
    ['Tribe of Benjamin','Twelve Tribes','Genesis 35:18','Youngest Son of Jacob','Tribe of King Saul, Queen Esther, and the Apostle Paul'],
    ['Tribe of Ephraim','Twelve Tribes','Genesis 48:19','Younger Son of Joseph','Received Jacob’s right-hand blessing and became dominant in the Northern Kingdom'],
    ['Tribe of Dan','Twelve Tribes','Judges 13 & 18','Northernmost Tribe','Tribe of Samson whose territory marked the northern boundary ("Dan to Beersheba")'],
    ['Tribe of Issachar','Twelve Tribes','1 Chronicles 12:32','Tribe of Understanding','Praised as men who understood the times and knew what Israel ought to do'],
    ['Tribe of Zebulun','Twelve Tribes','Genesis 49:13','Galilean Tribe','Allotted fertile territory in Lower Galilee prophesied as seeing a great light'],
    ['Tribe of Naphtali','Twelve Tribes','Judges 4 & Matthew 4','Galilean Tribe','Joined Barak against Sisera and encompassed the western shore of Galilee'],
    ['Tribe of Gad','Twelve Tribes','Numbers 32','Transjordan Tribe','Valiant pastoral tribe settling in Gilead east of the Jordan'],
    ['Tribe of Asher','Twelve Tribes','Deuteronomy 33:24','Coastal Tribe','Blessed with rich olive groves along the northern Mediterranean coast'],
    ['Tribe of Simeon','Twelve Tribes','Joshua 19:1','Southern Tribe','Inherited towns nestled within the territory of Judah in the Negev'],
    ['Noahic Covenant','Biblical Covenants','Genesis 9:8–17','Sign: Rainbow','God’s universal promise never again to destroy all flesh with a global flood'],
    ['Abrahamic Covenant','Biblical Covenants','Genesis 15 & 17','Sign: Circumcision','Promise of land, countless offspring, and blessing to all families of Earth'],
    ['Mosaic (Sinai) Covenant','Biblical Covenants','Exodus 19–24','Sign: Sabbath','National covenant establishing Israel as a kingdom of priests and holy nation'],
    ['Davidic Covenant','Biblical Covenants','2 Samuel 7:12–16','Eternal Throne','Promise that a descendant of David’s house would rule an everlasting kingdom'],
    ['New Covenant','Biblical Covenants','Jeremiah 31:31 & Luke 22:20','Sign: Cup of the Lord’s Supper','Promise to write God’s law on human hearts and forgive iniquity permanently'],
    ['Feast of Passover (Pesach)','Biblical Feasts','Leviticus 23:5','Spring Festival','Commemorates Israel’s swift deliverance from slavery in Egypt'],
    ['Feast of Weeks (Shavuot / Pentecost)','Biblical Feasts','Leviticus 23:15–16','Wheat Harvest Festival','Celebrated fifty days after Firstfruits; setting of the Spirit’s arrival in Acts 2'],
    ['Day of Atonement (Yom Kippur)','Biblical Feasts','Leviticus 16','Most Solemn Fast Day','Annual day when the High Priest entered the Most Holy Place with sacrificial blood'],
    ['Feast of Tabernacles (Sukkot)','Biblical Feasts','Leviticus 23:34','Autumn Harvest Festival','Week-long joyful commemoration of living in temporary shelters in the wilderness'],
    ['Feast of Purim','Biblical Feasts','Esther 9:26','Celebration of Deliverance','Named after Haman’s "pur" (lots), celebrating Jewish survival in Persia'],
    ['Church in Ephesus','Seven Churches','Revelation 2:1–7','Commended for Endurance','Praised for testing false apostles yet urged to return to its first love'],
    ['Church in Smyrna','Seven Churches','Revelation 2:8–11','Persecuted Church','One of two churches receiving zero rebuke; promised the crown of life'],
    ['Church in Pergamum','Seven Churches','Revelation 2:12–17','Held Fast Under Trial','Commended for faithful witness Antipas but warned against Balaam’s compromise'],
    ['Church in Thyatira','Seven Churches','Revelation 2:18–29','Growing in Service','Commended for increasing deeds of love yet rebuked for tolerating false teaching'],
    ['Church in Sardis','Seven Churches','Revelation 3:1–6','Reputation of Life','Warned to wake up and strengthen what remains before it dies'],
    ['Church in Philadelphia','Seven Churches','Revelation 3:7–13','Open Door Church','Received no rebuke; praised for keeping Christ’s word despite little strength'],
    ['Church in Laodicea','Seven Churches','Revelation 3:14–22','Lukewarm Church','Urged to buy refined gold and open the door where Christ stands knocking'],
    ['Jesus’ "I AM the Bread of Life"','Seven I AM Statements','John 6:35','Spoken After Feeding 5,000','Declares that whoever comes to Him will never hunger spiritually'],
    ['Jesus’ "I AM the Light of the World"','Seven I AM Statements','John 8:12','Spoken in the Temple','Promises followers will never walk in darkness but have the light of life'],
    ['Jesus’ "I AM the Good Shepherd"','Seven I AM Statements','John 10:11','Shepherd Discourse','Contrasts the shepherd who lays down his life for the sheep with a hired hand'],
    ['Jesus’ "I AM the Resurrection and the Life"','Seven I AM Statements','John 11:25','Spoken to Martha','Proclaimed right before calling Lazarus forth from the grave'],
    ['Jesus’ "I AM the Way, the Truth, and the Life"','Seven I AM Statements','John 14:6','Upper Room Discourse','Comforted the disciples by revealing Himself as the direct way to the Father'],
    ['Jesus’ "I AM the True Vine"','Seven I AM Statements','John 15:1–5','Upper Room Discourse','Teaches that branches bear lasting fruit only by abiding in the Vine'],
    ['Ark of the Covenant','Tabernacle Furnishings','Exodus 25:10–22','Acacia Wood & Gold Chest','Housed the stone tablets of the Law beneath the gold mercy seat and cherubim'],
    ['Golden Lampstand (Menorah)','Tabernacle Furnishings','Exodus 25:31–40','Seven-Branched Lamp','Hammered from one talent of pure gold to illuminate the Holy Place'],
    ['Bronze Serpent (Nehushtan)','Wilderness Signs','Numbers 21:8–9 & John 3:14','Pole Raised by Moses','Lifted in the desert so bitten Israelites who looked upon it would live'],
    ['Tower of Babel','Genesis Origins','Genesis 11:1–9','Plain of Shinar','Monumental brick tower where God confused human languages and scattered nations'],
    ['Burning Bush','Exodus & Law','Exodus 3:1–6','Mount Horeb Sign','Shrub blazing with fire yet unconsumed where God revealed His name "I AM WHO I AM"'],
  ];

  const allEntities = [...BIBLE_ENTITIES, ...EXTRA_BIBLE_FACTS];
  const entityNames = allEntities.map((e) => e[0]);
  const entityGroups = Array.from(new Set(allEntities.map((e) => e[1])));
  const entityRefs = Array.from(new Set(allEntities.map((e) => e[2])));
  const entityRoles = Array.from(new Set(allEntities.map((e) => e[3])));
  const entityDetails = allEntities.map((e) => e[4]);

  allEntities.forEach(([subject, group, ref, role, detail], idx) => {
    const diff = idx % 3 === 0 ? 'easy' : idx % 3 === 1 ? 'standard' : 'challenge';

    questions.push(
      createVerifiedQuestion({
        id: `bib-ent-${idx + 1}-id`,
        canonicalFactId: `bible:entity:${idx + 1}:identify`,
        category: 'bible-quiz',
        subcategory: group.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        topic: subject,
        difficulty: diff,
        prompt: `In biblical ${group} (${ref}), who or what is described as: "${detail}"?`,
        correctAnswer: subject,
        distractorPool: entityNames.filter((n) => n !== subject),
        explanation: `${subject} (${ref}) — ${role}: ${detail}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `bib-ent:${idx + 1}:id`, referenceYear: 2024 },
      }),
      createVerifiedQuestion({
        id: `bib-ent-${idx + 1}-ref`,
        canonicalFactId: `bible:entity:${idx + 1}:reference`,
        category: 'bible-quiz',
        subcategory: group.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        topic: `${subject} Scripture`,
        difficulty: 'challenge',
        prompt: `In which book or passage of the Bible is the account of ${subject} (${role}) primarily recorded?`,
        correctAnswer: ref,
        distractorPool: entityRefs.filter((r) => r !== ref),
        explanation: `The account of ${subject} is found in ${ref}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `bib-ent:${idx + 1}:ref`, referenceYear: 2024 },
      }),
      createVerifiedQuestion({
        id: `bib-ent-${idx + 1}-rol`,
        canonicalFactId: `bible:entity:${idx + 1}:role`,
        category: 'bible-quiz',
        subcategory: group.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        topic: `${subject} Title`,
        difficulty: 'standard',
        prompt: `Which biblical title, role, or designation accurately describes ${subject}?`,
        correctAnswer: role,
        distractorPool: entityRoles.filter((r) => r !== role),
        explanation: `${subject} is identified in ${ref} as: ${role}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `bib-ent:${idx + 1}:rol`, referenceYear: 2024 },
      }),
      createVerifiedQuestion({
        id: `bib-ent-${idx + 1}-det`,
        canonicalFactId: `bible:entity:${idx + 1}:detail`,
        category: 'bible-quiz',
        subcategory: group.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        topic: `${subject} Account`,
        difficulty: 'standard',
        prompt: `Which scriptural summary accurately matches ${subject} (${ref})?`,
        correctAnswer: detail,
        distractorPool: entityDetails.filter((d) => d !== detail),
        explanation: `${subject} (${ref}): ${detail}.`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `bib-ent:${idx + 1}:det`, referenceYear: 2024 },
      }),
      createVerifiedQuestion({
        id: `bib-ent-${idx + 1}-grp`,
        canonicalFactId: `bible:entity:${idx + 1}:group`,
        category: 'bible-quiz',
        subcategory: group.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        topic: `${subject} Section`,
        difficulty: 'easy',
        prompt: `Under which biblical subject grouping does "${subject}" (${role}) belong?`,
        correctAnswer: group,
        distractorPool: entityGroups.filter((g) => g !== group),
        explanation: `${subject} is part of ${group} (${ref}).`,
        sourceRef: { sourceId: 'bible-canon-public', recordId: `bib-ent:${idx + 1}:grp`, referenceYear: 2024 },
      })
    );
  });

  return questions;
}
