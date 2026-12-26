/*
 * LAC AI Copilot — Dữ liệu luật gợi ý (Phase 6C WP8c, E0). Tự soạn cho ENGLISH OS: KHÔNG chép từ từ điển, sách hay đề STUDY4.
 * Mỗi dòng có một câu PHẢI khớp và một câu KHÔNG được khớp; cả hai là test (tests/unit/ruleExtractor.test.js, W8C-1).
 * Mọi dạng chia được khai báo tường minh ở VERBS — bộ trích không đoán bằng hậu tố.
 * Đổi bất kỳ dòng nào → tăng GENERATOR_VERSION (được ghi vào provenance của mục đã duyệt).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const GENERATOR_VERSION = 'e0-1';

  /** động từ gốc → các dạng chia khác dạng gốc. */
  const VERBS = Object.freeze({
    achieve: 'achieves achieved achieving', address: 'addresses addressed addressing', apply: 'applies applied applying', attend: 'attends attended attending',
    back: 'backs backed backing', book: 'books booked booking', boost: 'boosts boosted boosting', break: 'breaks broke broken breaking', bring: 'brings brought bringing',
    call: 'calls called calling', cancel: 'cancels canceled cancelled canceling cancelling', carry: 'carries carried carrying', catch: 'catches caught catching',
    check: 'checks checked checking', come: 'comes came coming', comply: 'complies complied complying', conduct: 'conducts conducted conducting', cover: 'covers covered covering',
    cut: 'cuts cutting', deal: 'deals dealt dealing', do: 'does did done doing', draw: 'draws drew drawn drawing', drop: 'drops dropped dropping', earn: 'earns earned earning',
    figure: 'figures figured figuring', file: 'files filed filing', fill: 'fills filled filling', find: 'finds found finding', follow: 'follows followed following',
    gain: 'gains gained gaining', get: 'gets got gotten getting', give: 'gives gave given giving', go: 'goes went gone going', hand: 'hands handed handing',
    handle: 'handles handled handling', have: 'has had having', hold: 'holds held holding', increase: 'increases increased increasing', issue: 'issues issued issuing',
    keep: 'keeps kept keeping', launch: 'launches launched launching', lay: 'lays laid laying', log: 'logs logged logging', look: 'looks looked looking',
    make: 'makes made making', meet: 'meets met meeting', move: 'moves moved moving', narrow: 'narrows narrowed narrowing', offer: 'offers offered offering',
    pay: 'pays paid paying', phase: 'phases phased phasing', pick: 'picks picked picking', place: 'places placed placing', play: 'plays played playing',
    point: 'points pointed pointing', provide: 'provides provided providing', put: 'puts putting', raise: 'raises raised raising', reach: 'reaches reached reaching',
    request: 'requests requested requesting', roll: 'rolls rolled rolling', run: 'runs ran running', scale: 'scales scaled scaling', schedule: 'schedules scheduled scheduling',
    set: 'sets setting', ship: 'ships shipped shipping', show: 'shows showed shown showing', shut: 'shuts shutting', sign: 'signs signed signing', slow: 'slows slowed slowing',
    solve: 'solves solved solving', sort: 'sorts sorted sorting', speed: 'speeds sped speeded speeding', stand: 'stands stood standing', step: 'steps stepped stepping',
    submit: 'submits submitted submitting', take: 'takes took taken taking', throw: 'throws threw thrown throwing', track: 'tracks tracked tracking', turn: 'turns turned turning',
    work: 'works worked working', wrap: 'wraps wrapped wrapping', write: 'writes wrote written writing',
  });

  /**
   * Cụm động từ: [cụm, tuỳ chọn, câu phải khớp, câu không được khớp].
   *   sep: 1 → tân ngữ được chen giữa (tối đa 3 từ) · intr: 1 → nội động từ, theo sau là mạo từ/từ hạn định thì KHÔNG phải cụm này
   *   notPrev / notNext: từ đứng ngay trước / ngay sau làm mất nghĩa cụm động từ.
   */
  const OUT = { notNext: ['of'] };
  const PHRASAL = [
    ['carry out', { sep: 1, ...OUT }, 'We will carry out a short test on Friday.', 'He carried the box out of the room.'],
    ['set up', { sep: 1 }, 'I need to set up my new desk.', 'The set up was simple.'],
    ['put off', { sep: 1 }, 'Let us put off the picnic until Sunday.', 'She put the cup on the table and turned the lamp off.'],
    ['call off', { sep: 1 }, 'They may call off the match.', 'I will call the office after lunch.'],
    ['take over', { sep: 1 }, 'Lan will take over my shift.', 'It will take over an hour.'],
    ['set aside', { sep: 1 }, 'Try to set aside some money each month.', 'Set the cup on the left side.'],
    ['follow up', { notPrev: ['quick', 'short', 'first', 'second'] }, 'I will follow up with the supplier.', 'We had a quick follow up yesterday.'],
    ['look into', {}, 'We should look into this error.', 'Look, into the river it goes.'],
    ['figure out', { sep: 1, ...OUT }, 'I cannot figure out this chart.', 'The figure is out of date.'],
    ['fill out', { sep: 1, ...OUT }, 'Please fill out both pages.', 'Fill the bottle and go out.'],
    ['fill in', { sep: 1 }, 'You can fill in your name here.', 'Fill the bottle in the kitchen.'],
    ['turn down', { sep: 1 }, 'She had to turn down the offer.', 'Turn left and walk down the hill.'],
    ['turn off', { sep: 1 }, 'Remember to turn off the heater.', 'It was my turn, off we went.'],
    ['bring up', { sep: 1 }, 'I want to bring up one more point.', 'Bring the folder and come up.'],
    ['run out of', { notNext: ['the', 'a', 'an', 'this', 'that', 'my', 'his', 'her', 'our', 'their'] }, 'We may run out of paper soon.', 'The children run out of the house every morning.'],
    ['point out', { sep: 1, ...OUT }, 'May I point out a small mistake?', 'The point is out of reach.'],
    ['hand in', { sep: 1 }, 'Students hand in their essays on Monday.', 'He had a hand in the design.'],
    ['hand out', { sep: 1, ...OUT }, 'We will hand out free samples.', 'She put her hand out of the window.'],
    ['lay off', { sep: 1 }, 'The factory may lay off ten workers.', 'Lay the towel down and take your shoes off.'],
    ['back up', { sep: 1, notPrev: ['go', 'goes', 'went', 'going', 'come', 'comes', 'came', 'walk', 'walked', 'climb', 'climbed', 'look', 'looked', 'get', 'got', 'is', 'are', 'was', 'were', 'be'] }, 'You should back up your photos every week.', 'We walked back up the hill.'],
    ['check in', { intr: 1 }, 'Guests can check in after two.', 'I will check in the morning.'],
    ['check out', { sep: 1 }, 'We must check out before noon.', 'Check that everyone is out.'],
    ['sign up', { intr: 1 }, 'You can sign up online.', 'The sign up there is broken.'],
    ['log in', { intr: 1 }, 'I could not log in yesterday.', 'He wrote a log in English.'],
    ['log out', { intr: 1, ...OUT }, 'Do not forget to log out.', 'The log is out in the yard.'],
    ['drop off', { sep: 1 }, 'I will drop off the keys tonight.', 'Every drop fell off the leaf.'],
    ['pick up', { sep: 1 }, 'Can you pick up my parcel?', 'Pick a card and stand up.'],
    ['sort out', { sep: 1, ...OUT }, 'We need to sort out the seating plan.', 'This sort is out of stock.'],
    ['deal with', { notPrev: ['new', 'big', 'good', 'great', 'better', 'bad', 'final', 'special', 'trade', 'business'] }, 'I deal with orders from abroad.', 'We signed a new deal with a hotel.'],
    ['come up with', {}, 'Try to come up with three ideas.', 'Come up here with your bag.'],
    ['keep up with', {}, 'It is hard to keep up with the news.', 'Keep your spirits up with music.'],
    ['catch up on', {}, 'I need to catch up on my reading.', 'They catch fish up on the lake.'],
    ['cut back on', {}, 'We should cut back on travel.', 'She cut her hair back in May.'],
    ['cut down on', {}, 'I want to cut down on sugar.', 'They cut the tree down on Monday.'],
    ['get along with', {}, 'I get along with my neighbours.', 'Get a pen along with some paper.'],
    ['go over', {}, 'Let us go over the plan once more.', 'We go home when the show is over.'],
    ['give up', { sep: 1 }, 'Never give up your dream.', 'Give the tickets to the man up there.'],
    ['break down', {}, 'Old machines often break down.', 'After the break, down came the rain.'],
    ['find out', { ...OUT }, 'I want to find out the reason.', 'Find your coat, then go out.'],
    ['work out', { sep: 1, ...OUT }, 'We can work out the total later.', 'My work is out on the desk.'],
    ['write down', { sep: 1 }, 'Please write down your question.', 'Write to me when you come down.'],
    ['look up', { sep: 1, notNext: ['at', 'to'] }, 'I look up new words every night.', 'The children look up at the stars.'],
    ['look after', {}, 'My aunt will look after the cat.', 'Look, after lunch it will rain.'],
    ['look forward to', {}, 'I look forward to the weekend.', 'Look at the forward seats, to your left.'],
    ['throw away', { sep: 1 }, 'Do not throw away the receipt.', 'His last throw went away from us.'],
    ['put away', { sep: 1 }, 'Put away your phone, please.', 'I put it on a shelf far away.'],
    ['pay back', { sep: 1 }, 'I will pay back the loan in June.', 'Pay now and come back later.'],
    ['call back', { sep: 1 }, 'Could you call back after three?', 'I heard a call, back in the garden.'],
    ['move on', { intr: 1 }, 'Let us move on to the next topic.', 'Every move on the board matters.'],
    ['wrap up', { sep: 1 }, 'We should wrap up the talk by five.', 'She ate a wrap, up on the roof.'],
    ['narrow down', { sep: 1 }, 'We must narrow down the list.', 'The narrow road goes down to the sea.'],
    ['phase out', { sep: 1, ...OUT }, 'They plan to phase out plastic bags.', 'The first phase is out of my control.'],
    ['roll out', { sep: 1, ...OUT }, 'We will roll out the update in May.', 'The roll is out of the oven.'],
    ['scale back', { sep: 1 }, 'We had to scale back the project.', 'Put the scale back on the shelf.'],
    ['step down', { intr: 1 }, 'The chairman will step down in spring.', 'Mind the step, down there it is dark.'],
    ['stand out', { intr: 1, ...OUT }, 'Bright colours stand out well.', 'We stand out of the rain.'],
    ['show up', { intr: 1 }, 'Only six people may show up.', 'The show is up on the big screen.'],
    ['speed up', { sep: 1 }, 'This tool can speed up the work.', 'At that speed, up is easier than down.'],
    ['slow down', {}, 'Please slow down near the school.', 'A slow boat went down the river.'],
    ['shut down', { sep: 1 }, 'They will shut down the old plant.', 'Shut the gate and sit down.'],
  ];

  /**
   * Kết hợp từ: [cụm, dạng số nhiều của từ cuối ('' = không có), câu phải khớp, câu không được khớp].
   * Từ đầu nếu có trong VERBS thì nhận mọi dạng đã khai báo; vị trí "a/an/the" nhận mọi từ hạn định hoặc để trống.
   */
  const COLLOCATIONS = [
    ['meet a deadline', 'deadlines', 'We can meet a deadline like this.', 'We met before the deadline.'],
    ['make a decision', 'decisions', 'It is time to make a decision.', 'The decision was easy to make.'],
    ['place an order', 'orders', 'I would like to place an order.', 'This place is in order.'],
    ['conduct a survey', 'surveys', 'We plan to conduct a survey.', 'Her conduct in the survey was fair.'],
    ['launch a campaign', 'campaigns', 'They will launch a campaign in July.', 'The launch, a campaign of ours, went well.'],
    ['submit a report', 'reports', 'You must submit a report by noon.', 'Submit it, then report to me.'],
    ['reach an agreement', 'agreements', 'Both sides want to reach an agreement.', 'The agreement is out of reach.'],
    ['sign a contract', 'contracts', 'I will sign a contract tomorrow.', 'The sign on the contract is blue.'],
    ['hold a meeting', 'meetings', 'We hold a meeting every Monday.', 'Hold on, the meeting has not started.'],
    ['attend a meeting', 'meetings', 'I have to attend a meeting.', 'She will attend after the meeting.'],
    ['schedule an appointment', 'appointments', 'Call us to schedule an appointment.', 'My schedule has one appointment.'],
    ['cancel an appointment', 'appointments', 'You may cancel an appointment online.', 'Do not cancel, the appointment is free.'],
    ['make a reservation', 'reservations', 'I want to make a reservation for two.', 'The reservation they make is for two.'],
    ['book a flight', 'flights', 'Let me book a flight to Hue.', 'I read a book on the flight.'],
    ['give a presentation', 'presentations', 'She will give a presentation today.', 'Give me the presentation file.'],
    ['take a break', 'breaks', 'You should take a break.', 'Take care not to break it.'],
    ['take notes', '', 'I always take notes in class.', 'Take the notes from my desk.'],
    ['take responsibility for', '', 'We take responsibility for the delay.', 'The responsibility is hers to take, for now.'],
    ['take advantage of', '', 'Take advantage of the sale.', 'One advantage of the train is speed.'],
    ['take part in', '', 'Everyone can take part in the game.', 'Take this part in your left hand.'],
    ['pay attention to', '', 'Please pay attention to the signs.', 'Her pay drew attention to the gap.'],
    ['make progress', '', 'We make progress every week.', 'They make reports on progress.'],
    ['make an effort', 'efforts', 'Please make an effort to be early.', 'The effort they make is clear.'],
    ['make a mistake', 'mistakes', 'Anyone can make a mistake.', 'By mistake, I make too much rice.'],
    ['make a profit', 'profits', 'The shop will make a profit this year.', 'The profit we make is small.'],
    ['make a suggestion', 'suggestions', 'May I make a suggestion?', 'Whose suggestion did they make first?'],
    ['file a complaint', 'complaints', 'You can file a complaint by email.', 'The file has one complaint.'],
    ['handle a complaint', 'complaints', 'He knows how to handle a complaint.', 'The handle, a complaint of many users, was fixed.'],
    ['offer a discount', 'discounts', 'We offer a discount to students.', 'The offer has no discount.'],
    ['issue a refund', 'refunds', 'The shop will issue a refund.', 'The issue is about a refund.'],
    ['request a refund', 'refunds', 'You can request a refund here.', 'Your request, not the refund, is late.'],
    ['provide feedback', '', 'Please provide feedback after class.', 'Provide a form for feedback.'],
    ['raise awareness', '', 'The posters raise awareness of safety.', 'A raise is not about awareness.'],
    ['raise funds', '', 'We want to raise funds for the library.', 'The raise came from other funds.'],
    ['set a goal', 'goals', 'First, set a goal you can reach.', 'The set has one goal.'],
    ['achieve a goal', 'goals', 'It takes time to achieve a goal.', 'What they achieve is not the goal.'],
    ['solve a problem', 'problems', 'We must solve a problem with the lift.', 'To solve it, name the problem.'],
    ['address an issue', 'issues', 'The note will address an issue we saw.', 'Your address is not the issue.'],
    ['conduct an interview', 'interviews', 'I will conduct an interview at ten.', 'His conduct at the interview was good.'],
    ['conduct research', '', 'They conduct research on sleep.', 'The conduct of this research is slow.'],
    ['fill a position', 'positions', 'We need to fill a position in sales.', 'Fill it to this position.'],
    ['apply for a job', 'jobs', 'I will apply for a job there.', 'Apply it for an hour, then do the job.'],
    ['submit an application', 'applications', 'Submit an application before June.', 'Submit it with the application.'],
    ['gain experience', '', 'I want to gain experience in sales.', 'The gain was a new experience.'],
    ['earn a degree', 'degrees', 'She hopes to earn a degree.', 'What they earn depends on a degree.'],
    ['sign a lease', 'leases', 'We will sign a lease next week.', 'The sign says the lease is over.'],
    ['pay a fee', 'fees', 'Members pay a fee each year.', 'My pay is less than the fee.'],
    ['cover the cost', 'costs', 'This will cover the cost of lunch.', 'The cover adds to the cost.'],
    ['cut costs', '', 'We need to cut costs this year.', 'Our costs were cut in May.'],
    ['increase sales', '', 'The video may increase sales.', 'There was an increase in sales.'],
    ['boost productivity', '', 'Short breaks boost productivity.', 'A boost in productivity followed.'],
    ['meet a requirement', 'requirements', 'The room must meet a requirement for light.', 'We meet to read the requirement.'],
    ['follow a procedure', 'procedures', 'Staff follow a procedure for returns.', 'Follow me, the procedure is simple.'],
    ['comply with a regulation', 'regulations', 'Shops must comply with a regulation on noise.', 'They comply, but the regulation is old.'],
    ['ship an order', 'orders', 'We ship an order within a day.', 'The ship left in good order.'],
    ['track a shipment', 'shipments', 'You can track a shipment online.', 'The track is closed to the shipment.'],
    ['do business with', '', 'We do business with small farms.', 'What they do in business is up to them.'],
    ['keep a record', 'records', 'Please keep a record of your trips.', 'Keep calm, the record is safe.'],
    ['run a business', 'businesses', 'It is hard to run a business.', 'I run past a business school.'],
    ['have access to', '', 'All members have access to the gym.', 'They have easy ways to access it.'],
    ['draw a conclusion', 'conclusions', 'It is too early to draw a conclusion.', 'The draw was the conclusion of the show.'],
    ['play a role in', '', 'Teachers play a role in every success.', 'The play has one role in French.'],
  ];

  /** Động từ sau "look forward to": chắc chắn là động từ → strong; vừa danh từ vừa động từ → chỉ báo khi có tân ngữ/giới từ theo sau, weak. */
  const LF_VERB = 'meet|see|hear|receive|join|speak|discuss|welcome|get|have|be|attend|read|learn|go|come|collaborate|cooperate|continue|begin|do|make|write|send|serve|grow|know|hire|deliver|sell|celebrate';
  const LF_AMBIG = 'work|visit|call|talk|review|plan|return|answer|reply|help|support|start|test|travel|study|launch|contact';
  const LF_OBJ = 'you|him|her|them|us|me|it|with|the|a|an|your|our|my|his|their|this|that|again|together';
  const LF_LOOK = '\\b(?:look|looks|looked|looking) forward to ';

  /**
   * Lỗi hay gặp. `re` chạy trên câu đã chuẩn hoá (chữ thường, một dấu cách; dấu phẩy còn giữ là " , ").
   * `hit` phải bị báo; `ok` là câu đúng gần giống, KHÔNG được báo. wrong/right là ví dụ ngắn cố định, không phải văn bản người dùng dán.
   */
  const ERRORS = [
    { id: 'discuss_about', signal: 'strong', re: /\bdiscuss(?:es|ed|ing)? about\b/, title: 'discuss about', wrong: 'discuss about the plan', right: 'discuss the plan',
      why: '"discuss" đi thẳng với tân ngữ, không cần "about".', remedy: 'Bỏ "about" sau "discuss". Danh từ thì khác: "a discussion about…".',
      hit: 'We need to discuss about the menu.', ok: 'We had a discussion about the menu.' },
    { id: 'despite_of', signal: 'strong', re: /\bdespite of\b/, title: 'despite of', wrong: 'despite of the rain', right: 'despite the rain',
      why: '"despite" không đi với "of".', remedy: 'Dùng "despite" + danh từ, hoặc "in spite of" + danh từ.',
      hit: 'Despite of the noise, I slept well.', ok: 'In spite of the noise, I slept well.' },
    { id: 'informations', signal: 'strong', re: /\binformations\b/, title: 'informations', wrong: 'many informations', right: 'a lot of information',
      why: '"information" không đếm được nên không thêm "s".', remedy: 'Dùng "information" hoặc "a piece of information".',
      hit: 'Thank you for the informations.', ok: 'Thank you for the information.' },
    { id: 'advices', signal: 'strong', re: /\badvices\b/, title: 'advices', wrong: 'some advices', right: 'some advice',
      why: '"advice" không đếm được nên không thêm "s".', remedy: 'Dùng "advice" hoặc "a piece of advice". Động từ là "advise".',
      hit: 'My teacher gave me good advices.', ok: 'My teacher advises me every week.' },
    { id: 'equipments', signal: 'strong', re: /\bequipments\b/, title: 'equipments', wrong: 'new equipments', right: 'new equipment',
      why: '"equipment" không đếm được nên không thêm "s".', remedy: 'Dùng "equipment" hoặc "a piece of equipment".',
      hit: 'The gym bought new equipments.', ok: 'The gym bought new equipment.' },
    { id: 'explain_me', signal: 'strong', re: /\bexplain(?:s|ed|ing)? (?:me|us)\b/, title: 'explain me', wrong: 'explain me the rule', right: 'explain the rule to me',
      why: '"explain" không đi thẳng với người nghe.', remedy: 'Dùng "explain something to somebody".',
      hit: 'Can you explain me this rule?', ok: 'Can you explain this rule to me?' },
    { id: 'look_forward_to_v', signal: 'strong', re: new RegExp(`${LF_LOOK}(?:${LF_VERB})\\b`), weakRe: new RegExp(`${LF_LOOK}(?:${LF_AMBIG}) (?:${LF_OBJ})\\b`),
      title: 'look forward to + V', wrong: 'look forward to meet you', right: 'look forward to meeting you',
      why: '"to" ở đây là giới từ nên động từ theo sau thêm "-ing".', remedy: 'Dùng "look forward to" + danh từ hoặc V-ing.',
      hit: 'I look forward to meet your family.', ok: 'I look forward to meeting your family.' },
    { id: 'be_agree', signal: 'strong', re: /\b(?:am|is|are|was|were|i'm|we're|they're|you're|he's|she's) (?:not )?agree\b/, title: 'be agree', wrong: 'I am agree with you', right: 'I agree with you',
      why: '"agree" là động từ, không cần "be" đứng trước.', remedy: 'Dùng "agree" / "do not agree".',
      hit: 'I am agree with your idea.', ok: 'I agree with your idea, and we are agreed on the date.' },
    { id: 'depend_of', signal: 'strong', re: /\bdepend(?:s|ed|ing)? of\b/, title: 'depend of', wrong: 'It depends of the price', right: 'It depends on the price',
      why: '"depend" đi với "on".', remedy: 'Dùng "depend on".',
      hit: 'The time depends of the traffic.', ok: 'The time depends on the traffic.' },
    { id: 'contact_with', signal: 'strong', re: /\b(?:please|can|could|will|should|must|may) contact with\b/, title: 'contact with (động từ)', wrong: 'Please contact with us', right: 'Please contact us',
      why: 'Khi là động từ, "contact" đi thẳng với tân ngữ.', remedy: 'Bỏ "with". Danh từ thì khác: "in contact with…".',
      hit: 'Please contact with our office.', ok: 'We keep in contact with our office.' },
    { id: 'more_better', signal: 'weak', re: /\bmore (?:better|worse|easier|cheaper|faster|happier|busier)\b/, title: 'more + so sánh hơn', wrong: 'more easier', right: 'easier',
      why: 'Tính từ đã ở dạng so sánh hơn thì không thêm "more".', remedy: 'Bỏ "more", hoặc dùng "much" để nhấn mạnh: "much easier".',
      hit: 'This way is more easier.', ok: 'This way is much easier and more useful.' },
    { id: 'although_but', signal: 'weak', re: /^(?:although|though|even though) .*, but (?:i|we|you|he|she|it|they|there|the|this|that|my|our|your|his|her|their)\b/, title: 'although … but', wrong: 'Although it was late, but we stayed', right: 'Although it was late, we stayed',
      why: 'Tiếng Anh chỉ dùng một trong hai từ nối.', remedy: 'Giữ "although" hoặc giữ "but", không dùng cả hai.',
      hit: 'Although it was cold, but we went out.', ok: 'Although he had nothing but bread, he was happy.' },
    { id: 'because_so', signal: 'weak', re: /^because .*, so (?!many\b|much\b|few\b|little\b|far\b)/, title: 'because … so', wrong: 'Because it rained, so we stayed home', right: 'Because it rained, we stayed home',
      why: 'Tiếng Anh chỉ dùng một trong hai từ nối.', remedy: 'Giữ "because" hoặc giữ "so", không dùng cả hai.',
      hit: 'Because I was tired, so I left early.', ok: 'Because the shop closed, so many people went home.' },
    { id: 'suggest_to_v', signal: 'weak', re: /\bsuggest(?:s|ed|ing)? to (?:go|take|make|have|be|do|get|buy|eat|meet|hire|postpone|bring)\b/, title: 'suggest to + V', wrong: 'He suggested to go early', right: 'He suggested going early',
      why: '"suggest" đi với V-ing hoặc mệnh đề "that".', remedy: 'Dùng "suggest + V-ing" hoặc "suggest that somebody + V".',
      hit: 'My friend suggested to take a taxi.', ok: 'I suggested to my friend that we take a taxi.' },
    { id: 'interesting_in', signal: 'weak', re: /\b(?:i am|i'm|we are|we're|they are|they're|you are|you're|he is|he's|she is|she's) (?:very |really |so )?interesting in\b/, title: 'interesting in', wrong: 'I am interesting in music', right: 'I am interested in music',
      why: 'Cảm xúc của người dùng "-ed"; đặc điểm của vật dùng "-ing".', remedy: 'Dùng "be interested in".',
      hit: 'I am very interesting in cooking.', ok: 'This town is interesting in many ways.' },
  ];

  LAC.RuleData = Object.freeze({ GENERATOR_VERSION, VERBS, PHRASAL, COLLOCATIONS, ERRORS });
  if (typeof module !== 'undefined' && module.exports) module.exports = LAC.RuleData;
})(typeof globalThis !== 'undefined' ? globalThis : self);
