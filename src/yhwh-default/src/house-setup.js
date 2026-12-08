const progressKey = 'yhwh:play-console-guide:v1';

const steps = [
  {
    id: 'account',
    title: 'Create a Play Console account',
    paragraphs: [
      'Open Google Play Console and sign in as notarealdeveloper@gmail.com. The account owner must be at least 18.',
      'Choose Personal if you’re publishing in your own name. If an organization will own the app, choose Organization and follow Google’s organization verification steps. Review and accept the Google Play Developer Distribution Agreement during signup.',
    ],
    links: [
      ['Open Play Console signup', 'https://play.google.com/apps/publish/signup'],
      ['Compare account types', 'https://support.google.com/googleplay/android-developer/answer/13634885?hl=en'],
    ],
  },
  {
    id: 'registration',
    title: 'Pay the US$25 registration fee',
    paragraphs: [
      'When Play Console opens Google’s checkout, pay the one-time US$25 registration fee with a supported credit or debit card. Google Play does not accept prepaid cards.',
      'Keep the receipt Google emails you. Enter payment details on Google’s checkout page.',
    ],
    links: [['Google’s registration and payment guide', 'https://support.google.com/googleplay/android-developer/answer/6112435?hl=en']],
  },
  {
    id: 'identity',
    title: 'Verify your identity and contact details',
    paragraphs: [
      'Follow the verification tasks on Play Console Home. Link or create a Google payments profile with your legal name and address. Enter your public developer name and use the codes from Google to verify the requested email addresses and phone number.',
      'If Google asks for proof of identity, upload an accepted government-issued ID that matches the profile and watch for the decision by email. Google shows your developer email address publicly on Play.',
    ],
    links: [['Google’s identity verification guide', 'https://support.google.com/googleplay/android-developer/answer/10841920?hl=en']],
  },
  {
    id: 'device',
    title: 'Verify an Android device',
    paragraphs: [
      'For a new personal account, open the Android device verification task on Play Console Home. Scan its QR code with a physical, non-rooted Android device running Android 10 or later.',
      'In the Play Console mobile app, sign in as notarealdeveloper@gmail.com, select your developer account and tap Verify. When the task clears on Play Console Home, the device is verified.',
    ],
    links: [['Google’s device verification guide', 'https://support.google.com/googleplay/android-developer/answer/14316361?hl=en']],
  },
  {
    id: 'app',
    title: 'Create the app and its store listing',
    paragraphs: [
      'In Play Console, go to All apps → Create app. Choose the default language, enter the public app name, choose App or Game and Free or Paid, then complete the declarations and create the app.',
      'Use the app’s Dashboard to add its store description, icon, screenshots and support email. Complete the App content tasks, including Data safety, privacy policy, content rating, target audience, ads and app access. Provide reviewer access if the app requires sign-in.',
    ],
    links: [
      ['Create and set up an app', 'https://support.google.com/googleplay/android-developer/answer/9859152?hl=en'],
      ['Prepare the app for review', 'https://support.google.com/googleplay/android-developer/answer/9859455?hl=en'],
    ],
  },
  {
    id: 'upload',
    title: 'Build and upload a signed app bundle',
    paragraphs: [
      'Check Google’s current target Android API requirement. In Android Studio, use Build → Generate Signed Bundle / APK and choose Android App Bundle. Sign the release .aab with your upload key and keep the keystore secure.',
      'In Play Console, choose Test and release → Testing → Closed testing and manage or create a track. Use its Testers tab to assign an email list or Google Group and provide a way to send feedback.',
      'Click Create new release. Follow the Play App Signing prompts, upload the .aab, add release notes and resolve any errors. Review and roll out the test release, then use Publishing overview to send it for review if prompted.',
    ],
    links: [
      ['Sign an Android app bundle', 'https://developer.android.com/studio/publish/app-signing'],
      ['Check current target API requirements', 'https://support.google.com/googleplay/android-developer/answer/11926878?hl=en'],
      ['Prepare and roll out a release', 'https://support.google.com/googleplay/android-developer/answer/9859348?hl=en'],
    ],
  },
  {
    id: 'test',
    title: 'Complete closed testing and request production access',
    paragraphs: [
      'Share the closed track’s opt-in link from the Testers tab once the test is available. For a new personal account, at least 12 testers must stay opted in continuously for 14 days. Ask them to try the app and keep track of their feedback and what you changed.',
      'Once the requirement is met, use Apply for production on the app’s Dashboard. Answer Google’s questions about testing and release readiness, then wait for production access before starting the public release.',
    ],
    links: [
      ['Set up and share a closed test', 'https://support.google.com/googleplay/android-developer/answer/9845334?hl=en'],
      ['Google’s testing requirements for personal accounts', 'https://support.google.com/googleplay/android-developer/answer/14151465?hl=en'],
    ],
  },
  {
    id: 'publish',
    title: 'Release the app on Google Play',
    paragraphs: [
      'After Google grants production access, select the countries or regions where the app should be available. Create a release under Test and release → Production, select the tested bundle from the library or upload the signed release bundle, and add release notes.',
      'Review the release and start the production rollout. In Publishing overview, send any pending changes for review. Once Google approves the release and its status is live, open the Play Store listing to check that it’s available.',
    ],
    links: [
      ['Roll out the production release', 'https://support.google.com/googleplay/android-developer/answer/9859348?hl=en'],
      ['Track review and publishing', 'https://support.google.com/googleplay/android-developer/answer/9859654?hl=en'],
    ],
  },
];

function loadProgress() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(progressKey)); } catch { /* Start at the first step. */ }
  const completed = Array.isArray(saved?.completed) ? saved.completed : [];
  return {
    index: Math.max(0, steps.findIndex(step => step.id === saved?.step)),
    completed: new Set(steps.filter(step => completed.includes(step.id)).map(step => step.id)),
  };
}

export function createHouseSetup({ modal, escape }) {
  return function openHouseSetup() {
    const { index: savedIndex, completed } = loadProgress();
    let index = savedIndex;
    const dialog = modal('YHWH needs a house', '<div class="merch-guide house-guide"></div>');
    const guide = dialog.querySelector('.house-guide');

    function saveProgress() {
      try {
        localStorage.setItem(progressKey, JSON.stringify({ step: steps[index].id, completed: [...completed] }));
      } catch {
        guide.querySelector('[data-house-status]').textContent = 'Progress could not be saved on this installation.';
      }
    }

    function render() {
      const step = steps[index];
      const final = index === steps.length - 1;
      guide.innerHTML = `<p class="merch-progress"><small>Google Play walkthrough · Step ${index + 1} of ${steps.length} · <span data-house-count aria-live="polite">${completed.size} complete</span></small></p>
        <div class="setup-step">
          <h3 tabindex="-1">${escape(step.title)}</h3>
          ${step.paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join('')}
          <p class="merch-actions">${step.links.map(([label, url]) => `<a href="${escape(url)}" data-url="${escape(url)}">${escape(label)}</a>`).join('')}</p>
          <label class="merch-check"><input type="checkbox" data-house-check${completed.has(step.id) ? ' checked' : ''}> Mark step complete</label>
          <small data-house-status role="status" class="warning"></small>
        </div>
        <div class="dialog-actions merch-actions">
          <button type="button" data-house-back${index === 0 ? ' disabled' : ''}>Back</button>
          ${final ? '<button type="button" class="primary" data-house-done>Done</button>' : '<button type="button" class="primary" data-house-next>Next</button>'}
        </div>`;
      guide.closest('.dialog-body').scrollTop = 0;
      guide.querySelector('h3').focus({ preventScroll: true });
    }

    guide.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-house-done')) {
        dialog.close();
        return;
      }
      if (button.hasAttribute('data-house-back')) index--;
      else if (button.hasAttribute('data-house-next')) index++;
      else return;
      render();
      saveProgress();
    });
    guide.addEventListener('change', event => {
      if (!event.target.matches('[data-house-check]')) return;
      const { id } = steps[index];
      if (event.target.checked) completed.add(id);
      else completed.delete(id);
      guide.querySelector('[data-house-count]').textContent = `${completed.size} complete`;
      saveProgress();
    });

    render();
  };
}
