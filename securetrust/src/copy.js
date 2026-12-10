export const copy = {
  en: {
    nav: ['Home','How it works','Verify QR','Help & Support'], lang: 'हिन्दी', utility: 'Independent demonstration portal', notice: 'Test environment — no official records or government identity verification.',
    eyebrow:'BENEFICIARY SERVICES PORTAL', headline:['Your health coverage,','within reach.'], portalTitle:'Your health coverage, within reach.', description:'Access beneficiary services, manage your family records, and track your digital health card in one secure place.', checks:['Protected access','Privacy-first design'], login:'Sign in to the portal', loginSubtitle:'Choose how you want to access SecureTrust.', beneficiary:'Beneficiary', operator:'Operator', secure:'Secured by SecureTrust', operatorHint:'Use the email for your assigned staff account.', loginAs:'Sign in as', registrationHint:'New to SecureTrust? Create an account.', emailHint:'Enter your email to sign in.', forgotPassword:'Forgot password?', createAccount:'Create an account', backToLogin:'Back to sign in', resendPrompt:'Didn\'t receive the confirmation email?', emailLabel:'Email address', resendLink:'Resend confirmation link', moreSignIn:'More sign-in options', learnMore:'Learn more', mobileHint:'Enter your registered mobile number. We will send a one-time code (OTP).', mobileLabel:'Mobile number', sendOtp:'Send OTP', otpLabel:'One-time code (OTP)', verifyOtp:'Verify and sign in', resendOtp:'Resend OTP', changeNumber:'Use a different number', passkeySignIn:'Sign in with a passkey', otpSent:'Code sent. Check the SMS on your mobile.',
    label:'EXPLORE SERVICES', services:'What would you like to do?', intro:'Find the right service and get started in a few simple steps.',
    features:[['Find a beneficiary','Search your permitted beneficiary records and review family information.','Search records'],['Check card status','Track verification progress and preview or download your test health card.','Check status'],['Verify a QR code','Validate a SecureTrust test card without exposing personal information.','Verify a card']],
  },
  hi: {
    nav:['होम','कैसे काम करता है','QR सत्यापित करें','सहायता'], lang:'English', utility:'स्वतंत्र परीक्षण पोर्टल', notice:'परीक्षण वातावरण — कोई आधिकारिक रिकॉर्ड या सरकारी पहचान सत्यापन नहीं।',
    eyebrow:'लाभार्थी सेवा पोर्टल', headline:['आपका स्वास्थ्य कवरेज,','आपकी पहुँच में।'], portalTitle:'आपका स्वास्थ्य कवरेज, आपकी पहुँच में।', description:'एक सुरक्षित स्थान से लाभार्थी सेवाएँ पाएँ, परिवार के रिकॉर्ड देखें और डिजिटल स्वास्थ्य कार्ड की स्थिति जानें।', checks:['सुरक्षित पहुँच','निजता को प्राथमिकता'], login:'पोर्टल में साइन इन करें', loginSubtitle:'SecureTrust तक पहुँचने का तरीका चुनें।', beneficiary:'लाभार्थी', operator:'ऑपरेटर', secure:'SecureTrust द्वारा सुरक्षित', operatorHint:'अपने अधिकृत कर्मचारी खाते का ईमेल इस्तेमाल करें।', loginAs:'साइन इन करें', registrationHint:'SecureTrust में नए हैं? खाता बनाएँ।', emailHint:'साइन इन करने के लिए अपना ईमेल दर्ज करें।', forgotPassword:'पासवर्ड भूल गए?', createAccount:'खाता बनाएँ', backToLogin:'साइन इन पर वापस जाएँ', resendPrompt:'पुष्टिकरण ईमेल नहीं मिला?', emailLabel:'ईमेल पता', resendLink:'पुष्टिकरण लिंक पुनः भेजें', moreSignIn:'अधिक साइन-इन विकल्प', learnMore:'और जानें', mobileHint:'अपना पंजीकृत मोबाइल नंबर दर्ज करें। हम एक बार का कोड (OTP) भेजेंगे।', mobileLabel:'मोबाइल नंबर', sendOtp:'OTP भेजें', otpLabel:'एक बार का कोड (OTP)', verifyOtp:'सत्यापित करें और साइन इन करें', resendOtp:'OTP पुनः भेजें', changeNumber:'दूसरा नंबर इस्तेमाल करें', passkeySignIn:'पासकी से साइन इन करें', otpSent:'कोड भेज दिया गया है। अपने मोबाइल पर SMS देखें।',
    label:'सेवाएँ', services:'आप क्या करना चाहेंगे?', intro:'सही सेवा चुनें और कुछ आसान चरणों में शुरू करें।',
    features:[['लाभार्थी खोजें','अनुमत रिकॉर्ड और परिवार की जानकारी देखें।','रिकॉर्ड खोजें'],['कार्ड की स्थिति देखें','सत्यापन की प्रगति देखें और परीक्षण स्वास्थ्य कार्ड डाउनलोड करें।','स्थिति देखें'],['QR कोड सत्यापित करें','व्यक्तिगत जानकारी दिखाए बिना परीक्षण कार्ड जाँचें।','कार्ड जाँचें']],
  },
};

export const roles = {
  beneficiary: ['Beneficiary','Find your household record, request a synthetic review and manage your test card.'],
  hospital: ['Hospital Operator / PMAM','Review assigned hospital cases and submit synthetic verification requests.'],
  csc: ['CSC Operator','View assigned households and submit synthetic verification requests.'],
  agency: ['Agency Operator','Review your assigned records and submit synthetic verification requests.'],
  isa: ['ISA Approver','Make first-stage decisions on assigned synthetic verification requests.'],
  sha: ['SHA Approver','Make final decisions on assigned requests after first-stage approval.'],
  admin: ['Administrator','Manage account permissions and assignments, and review operational activity.'],
  auditor: ['Auditor','Inspect and export read-only audit evidence and independently check the stored chain.'],
};
export const status = { submitted:'Awaiting ISA review', isa_approved:'Awaiting SHA review', approved:'Test verification approved', rejected:'Test verification rejected' };
