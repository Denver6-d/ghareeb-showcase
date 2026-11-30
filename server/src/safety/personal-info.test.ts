import { describe, expect, it } from "vitest";
import { SafetyFilter } from "./filter.js";
import { findPersonalInfo } from "./personal-info.js";

const filter = new SafetyFilter();

describe("phone numbers", () => {
  it.each([
    // Iraqi mobile numbers.
    "07701234567",
    "0770 123 4567",
    "0770-123-4567",
    "0770.123.4567",
    "(0770) 123-4567",
    "0770 - 123 - 4567",
    "770 123 4567",
    // International forms.
    "+9647701234567",
    "+964 770 123 4567",
    "+964-770-123-4567",
    "00964 770 123 4567",
    // Arabic-Indic and Persian digits.
    "٠٧٧٠١٢٣٤٥٦٧",
    "٠٧٧٠ ١٢٣ ٤٥٦٧",
    "٠٧٧٠-١٢٣-٤٥٦٧",
    "۰۷۷۰۱۲۳۴۵۶۷",
    // Inside a sentence, and digit by digit.
    "هذا رقمي 07701234567 راسلني",
    "رقمي 0 7 7 0 1 2 3 4 5 6 7",
    "call me 0770 123 4567 ok",
    // Any 8 or more digits.
    "12345678",
    "1234 5678",
  ])("blocks %s", (text) => {
    expect(findPersonalInfo(text)).toBe("phone");
    expect(filter.precheck(text)).toEqual({ allowed: false, code: "personal_info_not_allowed" });
  });
});

describe("email addresses and social handles", () => {
  it.each([
    // Email addresses.
    "ahmed@gmail.com",
    "ahmed.ali99@yahoo.com",
    "ايميلي ahmed_k@hotmail.com",
    "ahmed @ gmail . com",
    "gmail ahmed99",
    // Handles with @.
    "@ahmed_99",
    "تابعني @ali.k",
    "telegram @user_name",
    // A platform name followed by a username.
    "insta ahmed_99",
    "my insta is ahmed99",
    "instagram: ahmed.ali",
    "snap x_ali",
    "add me on snapchat alooosh",
    "telegram ali_iq",
    "whatsapp me on ahmed99",
    "انستا ahmed.ali",
    "انستاي ahmed_k",
    "حسابي بالانستا ahmed99",
    "سناب: x_ali",
    "ضيفني سناب alooosh",
    "تلي ali_iq",
    "تليجرام مالتي ali99",
    "واتساب ahmed77",
    "تيك توك ali.official",
  ])("blocks %s", (text) => {
    expect(findPersonalInfo(text)).toBe("handle");
    expect(filter.precheck(text)).toEqual({ allowed: false, code: "personal_info_not_allowed" });
  });
});

describe("numbers and mentions that are not personal information", () => {
  it.each([
    // Short numbers.
    "3.5",
    "معدلي 3.5 من 4",
    "سنة 2026",
    "تولد 1998 وعمري 28",
    "عمري 25 سنة وطولي 175",
    "عندي 3 اخوة و 2 خوات",
    "الساعة 10:30 باجر",
    // Prices.
    "السعر 25000 دينار",
    "اشتريته ب 150 الف",
    "1,500,000 دينار",
    "$1500",
    "خصم 50% على كل شي",
    // Dates.
    "12/05/2026",
    "2026-05-12",
    "موعدي يوم 3-11-2026",
    // Talking about a platform without giving an account.
    "احب الانستا هواي",
    "عندك سناب؟",
    "تيك توك يضيع وقتي",
    "شفت فيديو بالانستا امس",
    "instagram is boring",
    "i deleted snapchat yesterday",
    "ايميلي ما يشتغل",
  ])("allows %s", (text) => {
    expect(findPersonalInfo(text)).toBeNull();
    expect(filter.precheck(text)).toEqual({ allowed: true });
  });
});
