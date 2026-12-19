const RATING4 = ['1 – Poor', '2 – Satisfactory', '3 – Good', '4 – Excellent'];

export const sections = [
  {
    title: 'A. Renewal and overall experience',
    questions: [
      {
        id: 'q1', type: 'multi', label: 'What were the reasons you decided not to renew your Glixify subscription?',
        hint: 'Select all that apply.',
        options: [
          'I completed my intended programme', 'I did not use the app regularly', 'I found the app difficult to use',
          'I experienced CGM/wearable connectivity issues', 'I did not receive sufficient guidance or follow-up',
          'I found it difficult to follow the recommended programme', 'I was unable to dedicate sufficient time',
          'I switched to another health programme', 'I only intended to use the programme for a short period', 'Other',
        ],
        other: true,
      },
      {
        id: 'q2', type: 'select', label: 'How would you rate your overall experience with Glixify?', hint: 'Select one.',
        options: ['1 – Dissatisfied', '2 – Satisfied', '3 – Good', '4 – Excellent'], comments: true,
      },
    ],
  },
  {
    title: 'B. Product, clinical and health outcomes',
    questions: [
      {
        id: 'q3', type: 'grid', label: 'How would you rate the following aspects of your Glixify experience?',
        options: RATING4,
        rows: [
          ['app', 'Mobile application experience'], ['dashboard', 'Health dashboard and reports'],
          ['cgm', 'CGM and glucose monitoring experience'], ['insights', 'Health insights and personalized recommendations'],
          ['biomarkers', 'Biomarker tracking and interpretation'], ['doctor', 'Doctor consultation experience'],
          ['dha', 'Health Advisor (DHA) consultation experience'], ['support', 'Customer support experience'],
        ],
      },
      {
        id: 'q4', type: 'multi', label: 'During your time with Glixify, did you notice any improvements in your health understanding or lifestyle?',
        hint: 'Select all that apply.',
        options: [
          'Better understanding of my glucose patterns', 'Improved food choices and eating habits',
          'Better awareness of my metabolic health', 'Improved lifestyle habits', 'Improved health markers (where measured)',
          'Better understanding of how food, sleep and activity affect my health', 'No noticeable improvements',
          'Too early to assess', 'Other',
        ],
        other: true,
      },
      {
        id: 'q5', type: 'select', label: 'How regularly were you able to participate in the Glixify programme?', hint: 'Select one.',
        options: ['Consistently', 'Most of the time', 'Occasionally', 'Rarely'],
        followUp: {
          when: ['Occasionally', 'Rarely'], id: 'q5_barriers', type: 'multi',
          label: 'What made it difficult to participate regularly? (Select all that apply)',
          options: [
            'Time constraints or work commitments', 'Difficulty using the app', 'Difficulty maintaining food logs',
            'Difficulty using or syncing the CGM/wearable', 'Insufficient follow-up or engagement from the team',
            'Difficulty following the recommended programme', 'Other',
          ],
          other: true,
        },
      },
      {
        id: 'q6', type: 'multi', label: 'What improvements would make Glixify more useful to you?', hint: 'Select all that apply.',
        options: [
          'More personalised health recommendations', 'More actionable CGM insights and food-response analysis',
          'Better integration of wearable and health data', 'More frequent doctor/Health Advisor consultations',
          'Better nutrition and dietary guidance', 'Better weight management support', 'More sleep, stress and fitness insights',
          'Easier-to-understand health reports', 'Better app experience and usability', 'More frequent follow-ups and accountability',
          'Clearer tracking of health progress and outcomes', 'Other',
        ],
        other: true,
      },
    ],
  },
  {
    title: 'C. Pricing and subscription value',
    questions: [
      {
        id: 'q7', type: 'select', label: 'How did you perceive the value of Glixify relative to the subscription cost?', hint: 'Select one.',
        options: ['Excellent value for money', 'Good value for money', 'Fair value for money', 'Poor value for money', 'Too expensive for my budget', 'Unable to assess'],
        comments: true,
      },
      {
        id: 'q8', type: 'select', label: 'What subscription model would make it easier for you to continue with Glixify?', hint: 'Select one.',
        options: ['Monthly subscription', 'Quarterly subscription', 'Six-month subscription', 'Annual subscription', 'Pay-as-you-go / modular services', 'Other'],
        other: true,
      },
    ],
  },
  {
    title: 'D. Opportunity to rejoin',
    questions: [
      {
        id: 'q9', type: 'select', label: 'Would you consider rejoining Glixify in the future if improvements were made based on your feedback?',
        hint: 'Select one.', options: ['Yes, definitely', 'Maybe, depending on the improvements', 'No'], comments: true,
      },
      {
        id: 'q10', type: 'multi', label: 'What would encourage you to restart your Glixify subscription?', hint: 'Select all that apply.',
        options: [
          'Reduced subscription pricing', 'Flexible subscription options', 'More personalised health plans',
          'Demonstrable progress in my health markers', 'More regular doctor consultations',
          'Better Health Advisor support and follow-ups', 'Improved app and device experience',
          'Better CGM and wearable integration', 'More actionable health insights', 'Better customer support', 'Other',
        ],
        other: true,
      },
      { id: 'q11', type: 'text', label: 'Is there anything else you would like Glixify to improve or know about your experience?', hint: 'Open-ended response.' },
    ],
  },
  {
    title: 'E. Follow-up',
    questions: [
      {
        id: 'q12', type: 'select', label: 'May the Glixify team contact you to understand your feedback further and discuss potential improvements?',
        hint: 'Select one.', options: ['Yes', 'No'],
        followUp: {
          when: ['Yes'], id: 'q12_method', type: 'select', label: 'Preferred contact method', options: ['Phone', 'WhatsApp', 'Email'],
          extraText: { id: 'q12_details', label: 'Preferred contact details (if different from registered details)' },
        },
      },
    ],
  },
];

export const allQuestions = sections.flatMap((s) => s.questions);
