/** Draft policy text for the demo build. Bracketed items are open and must be filled and reviewed by counsel before store submission. */
import { GRIEVANCE_EMAIL, GRIEVANCE_OFFICER } from "./contact";

export type LegalDoc = { title: string; sub: string; sections: { h: string; p: string[] }[] };

export const COMPANY = "Medmate India Technology Private Limited";
export const UPDATED = "1 October 2026";
const OFFICER = GRIEVANCE_OFFICER || "[Name to be added]";
const OFFICER_EMAIL = GRIEVANCE_EMAIL || "[to be added]";

export const LEGAL: Record<string, LegalDoc> = {
  privacy: {
    title: "Privacy Policy",
    sub: "What we collect, why, who sees it, and your choices",
    sections: [
      { h: "Who we are", p: [`${COMPANY} (“MedMate”, “we”) runs the MedMate app, which connects you with licensed neighbourhood pharmacies for delivery of medicines and health products. We decide why and how your personal data is used (the “data fiduciary” under India’s Digital Personal Data Protection Act, 2023).`] },
      { h: "What we collect", p: [
        "Account: your mobile number, name and delivery addresses.",
        "Orders and payments: items ordered, amounts, payment method type and status. We never receive or store your full card number, CVV or UPI PIN; these stay with the payment partner.",
        "Health information: prescriptions you upload, medicines you order, your medicine schedule, consult notes, and your ABHA number if you choose to link it. This is sensitive. You allow its use when you accept the Terms and Conditions, and you can withdraw that in Account → Privacy and permissions.",
        "Location: your position when you tap “Use my current location”, only while the app is open. We do not collect location in the background.",
        "Camera and microphone: only when you photograph a prescription or join a doctor call.",
        "Contacts: only the people you pick when inviting friends. We do not upload your address book.",
        "App activity and device data: screens opened, searches and crash information. You allow this when you accept the Terms and Conditions and can turn it off in Account → Privacy and permissions.",
      ] },
      { h: "Why we use it", p: [
        "To confirm your account, find pharmacies near you, process and deliver your orders, let a pharmacist check prescriptions, take payments, and support you.",
        "To send order updates and reminders you ask for. We send offers only if you turn on “Offers and reminders”.",
        "To prevent fraud, meet legal duties, and improve the app (activity data, which you can turn off).",
        "We do not sell your data and do not use health information for advertising.",
      ] },
      { h: "Who we share it with", p: [
        "Map tiles and the delivery route on the tracking screen come from OpenStreetMap and the OSRM routing service. They receive the pharmacy and delivery coordinates for that order, not your name or number.",
        "The pharmacy that fulfils your order (name, address, items, prescription) and the delivery partner (name, address, phone, for that delivery only).",
        "Our payment partner, for the amount and order number. Doctors, for consults you start. Service providers who host or secure our systems, under contract.",
        "Authorities, where the law requires it.",
      ] },
      { h: "How long we keep it", p: ["We keep your data while your account is active. When you delete your account we erase your personal data, except records the law requires us or the pharmacy to keep (for example dispensing and tax records), which are kept separately for the legally required period [period to be confirmed by counsel] and then deleted."] },
      { h: "Your choices and rights", p: [
        "Change or withdraw any consent in Account → Privacy and permissions. Withdrawing is as easy as giving it.",
        "Download a copy of your data, correct it, or delete your account in the same place.",
        "You may nominate someone to exercise your rights if you die or cannot act, and you may complain to us first and then to the Data Protection Board of India.",
        "The app is for people aged 18 and over. We do not knowingly collect data from children.",
      ] },
      { h: "Security", p: ["Data is encrypted in transit and at rest [to be confirmed at launch]. Access is limited to people who need it. If a breach affects you, we will tell you and the authorities as the law requires."] },
      { h: "Grievance Officer", p: [OFFICER + ", Grievance Officer, " + COMPANY + ", Bengaluru. Email: " + OFFICER_EMAIL + ". We acknowledge complaints within 24 hours and aim to resolve them within 15 days."] },
      { h: "Changes", p: ["If we change this policy in a way that matters, we will tell you in the app and ask again where consent is needed. Last updated " + UPDATED + "."] },
    ],
  },
  terms: {
    title: "Terms and Conditions",
    sub: "The rules for using MedMate, and what you allow us to use",
    sections: [
      { h: "What MedMate is", p: ["MedMate is a technology platform. Medicines and health products are sold and dispensed by independent licensed pharmacies. Each pharmacy is responsible for what it dispenses; MedMate is responsible for the platform, delivery coordination and support."] },
      { h: "Who can use it", p: ["You must be 18 or older and provide a working mobile number. Keep your login code private."] },
      { h: "Use of your health information", p: [
        "By accepting these Terms you allow MedMate to use your health information to provide the service. This means prescriptions you upload, medicines you order, your medicine schedule, family health details you add, consult notes and your ABHA number if you link it.",
        "We use it to fill and deliver your orders, to let a registered pharmacist check prescriptions, to connect you with a doctor when you ask, to save it so you can reorder, and to send the reminders you set. We share it only with the pharmacy that fulfils your order, the doctor you consult, and service providers who work for us under contract.",
        "We never use your health information for advertising and never sell it.",
        "You can withdraw this permission at any time in Account → Privacy and permissions → Health information. If you do, you can still buy items that need no prescription, and we will ask again if you upload a prescription or start a consult.",
      ] },
      { h: "Usage and activity data", p: [
        "By accepting these Terms you allow MedMate to collect information about how you use the app: screens opened, searches, taps, and crash and performance information.",
        "We use it to fix problems, keep the service secure and improve MedMate. We do not use it for advertising, do not link it to your health information for any other purpose, and do not sell it.",
        "You can turn this off at any time in Account → Privacy and permissions → Usage and activity. Nothing in the app stops working if you do.",
      ] },
      { h: "Prescriptions", p: ["Prescription-only medicines are dispensed only against a valid prescription checked by a registered pharmacist. We do not supply medicines that the law bans from online sale. Giving a false or altered prescription is an offence and may lead to account closure."] },
      { h: "Doctor consults", p: ["Consults are with registered medical practitioners and follow the Telemedicine Practice Guidelines [to be confirmed]. They are not for emergencies. In an emergency call 112 or go to the nearest hospital."] },
      { h: "Orders, prices and delivery", p: ["Prices, availability and delivery times come from the pharmacy and can change until you pay. Delivery times are estimates. You can cancel free of charge until the pharmacy starts packing."] },
      { h: "Payments and refunds", p: ["See the Payments and Refunds policy."] },
      { h: "Medical information", p: ["Information in the app, including medicine details, is for general information and does not replace advice from your doctor or pharmacist."] },
      { h: "Your account", p: ["You can delete your account any time in Account → Privacy and permissions. We may suspend accounts for misuse, fraud or breach of these terms."] },
      { h: "Law and disputes", p: ["Indian law applies. Courts at Bengaluru have jurisdiction [to be confirmed by counsel]. Last updated " + UPDATED + "."] },
    ],
  },
  payments: {
    title: "Payments and Refunds",
    sub: "How paying works and when you get money back",
    sections: [
      { h: "How you can pay", p: ["UPI, credit or debit card, or Cash on Delivery where offered. Online payments are processed by an RBI-authorised payment partner and may need approval by your bank (OTP, 3-D Secure or UPI PIN)."] },
      { h: "What MedMate stores", p: ["We keep the order amount, method type and payment status. We never see or store your full card number, CVV, UPI PIN or net-banking password. If you choose to save a card, it is kept by the payment partner as a secure token, as RBI rules require."] },
      { h: "Refunds", p: ["If an order is cancelled before packing, an item is out of stock, or a pharmacist cannot dispense it, you are refunded in full to the original payment method [refund timeline to be confirmed with the payment partner]. MedMate Money is credited instantly if you prefer."] },
      { h: "Failed payments", p: ["If money is deducted but the order is not confirmed, it is returned automatically by your bank or the payment partner, usually within a few working days."] },
      { h: "Apple and Google billing", p: ["Medicines and health products are physical goods, so payment is taken by our payment partner, not through in-app purchase."] },
    ],
  },
  "delete-account": {
    title: "Delete your account",
    sub: "How to erase your MedMate account and data",
    sections: [
      { h: "In the app", p: ["Open Account → Privacy and permissions → Delete my account, then confirm. Your account and personal data are erased straight away on your device and queued for erasure from our systems."] },
      { h: "Without the app", p: ["Email " + OFFICER_EMAIL + " from the number you registered with, or write to the Grievance Officer in the Privacy Policy. We will confirm your request and complete it within [period to be confirmed]."] },
      { h: "What is deleted", p: ["Your profile, addresses, prescriptions you uploaded, medicine schedule, saved preferences and consents."] },
      { h: "What we must keep", p: ["Records the law requires us or the pharmacy to keep, such as dispensing and tax records. They are kept separately, not used for anything else, and deleted once the required period ends."] },
    ],
  },
};
