-- Sources: trusted pages that back up a daily step's advice.
--
-- Why a fixed list? The steps are written by an AI, and an AI asked for
-- "sources" will happily invent book titles and links that look real but
-- don't exist. So the AI never writes a link here. It only picks ids from
-- the list below, the server throws away any id it doesn't know, and the
-- title, publisher and address the user sees always come from this file.
--
-- Every page here was opened and checked by hand (2026-12-12). To add one:
-- open the page, check that it really says what its topics promise, give
-- it a new short id, and keep the address on https from a health service,
-- government, university or well-known standards site.

local M = {}

M.CATALOG = {
    -- Moving and exercise
    { id = "who-activity", publisher = "World Health Organization", title = "Physical activity: how much adults need",
      url = "https://www.who.int/news-room/fact-sheets/detail/physical-activity",
      topics = "exercise, 150 minutes a week, moving more, sitting less, walking" },
    { id = "nhs-activity", publisher = "NHS", title = "Physical activity guidelines for adults",
      url = "https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-for-adults-aged-19-to-64/",
      topics = "weekly exercise, moderate and vigorous activity, strength on 2 days a week" },
    { id = "nhs-couch-5k", publisher = "NHS", title = "Couch to 5K: a beginner running plan",
      url = "https://www.nhs.uk/live-well/exercise/get-running-with-couch-to-5k/",
      topics = "start running, beginner running, 5 km in 9 weeks, building up slowly" },
    { id = "nhs-strength", publisher = "NHS", title = "Strength exercises you can do at home",
      url = "https://www.nhs.uk/live-well/exercise/strength-exercises",
      topics = "strength training, squats, press-ups, home workout, muscles" },

    -- Sleep, food and body
    { id = "nhs-sleep", publisher = "NHS", title = "Fall asleep faster and sleep better",
      url = "https://www.nhs.uk/every-mind-matters/mental-wellbeing-tips/how-to-fall-asleep-faster-and-sleep-better/",
      topics = "sleep routine, bedtime, screens before bed, relaxing, sleep hygiene" },
    { id = "aasm-sleep", publisher = "American Academy of Sleep Medicine", title = "How much sleep do I really need?",
      url = "https://sleepeducation.org/how-much-sleep-do-i-really-need/",
      topics = "hours of sleep, 7 or more hours for adults, sleep for teens" },
    { id = "nhs-eatwell", publisher = "NHS", title = "The Eatwell Guide: a balanced diet",
      url = "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/",
      topics = "healthy eating, fruit and vegetables, meal planning, balanced plate, less sugar" },
    { id = "nhs-water", publisher = "NHS", title = "Water, drinks and hydration",
      url = "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/water-drinks-nutrition/",
      topics = "drinking water, 6 to 8 glasses a day, sugary drinks, caffeine" },
    { id = "nhs-quit-smoking", publisher = "NHS", title = "Quit smoking: free support and a quit plan",
      url = "https://www.nhs.uk/better-health/quit-smoking/",
      topics = "stop smoking, vaping, cravings, quit plan" },

    -- Mind and feelings
    { id = "nhs-mindfulness", publisher = "NHS", title = "Mindfulness",
      url = "https://www.nhs.uk/mental-health/self-help/tips-and-support/mindfulness/",
      topics = "meditation, breathing, being present, calm, focus" },
    { id = "nhs-five-steps", publisher = "NHS", title = "5 steps to mental wellbeing",
      url = "https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/five-steps-to-mental-wellbeing",
      topics = "connecting with people, friends, family, learning new skills, helping others, feeling better" },
    { id = "nhs-stress", publisher = "NHS", title = "10 stress busters",
      url = "https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/tips-to-reduce-stress/",
      topics = "stress, taking control, breaks, worry, too much to do" },

    -- Habits, goals and learning
    { id = "habit-study", publisher = "British Journal of General Practice", title = "Making health habitual (habit research)",
      url = "https://pmc.ncbi.nlm.nih.gov/articles/PMC3505409/",
      topics = "building a habit, same time and place every day, small repeated actions, about 10 weeks" },
    { id = "if-then-plans", publisher = "US National Cancer Institute", title = "If-then plans (implementation intentions)",
      url = "https://cancercontrol.cancer.gov/brp/research/constructs/implementation-intentions",
      topics = "planning when and where, if-then plans, starting a task, beating procrastination" },
    { id = "learning-science", publisher = "Cognitive Research (Springer)", title = "Teaching the science of learning",
      url = "https://cognitiveresearchjournal.springeropen.com/articles/10.1186/s41235-017-0087-y",
      topics = "studying, spaced practice, testing yourself, flashcards, learning a language, school" },
    { id = "mdn-learn", publisher = "MDN Web Docs (Mozilla)", title = "Learn web development",
      url = "https://developer.mozilla.org/en-US/docs/Learn_web_development",
      topics = "coding, HTML, CSS, JavaScript, building a website, programming" },

    -- Money and work
    { id = "budget-basics", publisher = "consumer.gov (US FTC)", title = "Making a budget",
      url = "https://consumer.gov/your-money/making-budget",
      topics = "budget, saving money, tracking spending, income and bills" },
    { id = "cv-advice", publisher = "National Careers Service", title = "How to write a CV",
      url = "https://nationalcareers.service.gov.uk/careers-advice/cv-sections",
      topics = "CV, resume, applying for jobs, first job" },
    { id = "interview-advice", publisher = "National Careers Service", title = "Interview tips",
      url = "https://nationalcareers.service.gov.uk/careers-advice/interview-advice",
      topics = "job interview, preparing answers, what to expect" },
}

local BY_ID = {}
for _, source in ipairs(M.CATALOG) do
    BY_ID[source.id] = source
end

-- At most this many sources per step: a short list is easier to trust.
M.MAX_PER_STEP = 3

-- Keeps only ids that are in the list, once each, at most MAX_PER_STEP.
-- Returns an array of ids (maybe empty), or nil if `ids` isn't a list.
function M.clean_ids(ids)
    if type(ids) ~= "table" then
        return nil
    end
    local clean, seen = {}, {}
    for _, id in ipairs(ids) do
        if type(id) == "string" and BY_ID[id] and not seen[id] and #clean < M.MAX_PER_STEP then
            seen[id] = true
            clean[#clean + 1] = id
        end
    end
    return clean
end

-- Turns saved ids into what the browser shows. Unknown ids (for example
-- one removed from the list later) are skipped.
function M.resolve(ids)
    local list = {}
    for _, id in ipairs(M.clean_ids(ids) or {}) do
        local source = BY_ID[id]
        list[#list + 1] = { title = source.title, publisher = source.publisher, url = source.url }
    end
    return list
end

-- The short menu the AI picks from: id and topics, no links.
function M.menu()
    local menu = {}
    for _, source in ipairs(M.CATALOG) do
        menu[#menu + 1] = { id = source.id, about = source.title .. ": " .. source.topics }
    end
    return menu
end

return M
