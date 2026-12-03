/**
 * Envío completo y ficticio de una solicitud, para semillas y pruebas.
 *
 * Desde que `createRequest` solo acepta la forma completa, quien antes
 * registraba con el texto de necesidades lo pasa aquí: el texto viaja como
 * `otherAccessNeed`, sin necesidades del catálogo, así la solicitud guarda en
 * `accessNeeds` el mismo texto recortado que guardaba la forma anterior. El
 * resto de los campos son datos ficticios válidos.
 */
export function fictitiousRequestSubmission(accessNeeds: string) {
  return {
    needSummary: "Necesidad ficticia para semillas y pruebas",
    expectedOutcome: "Acordar apoyos ficticios",
    accessNeeds: [],
    otherAccessNeed: accessNeeds,
    modalityPreference: "online" as const,
    generalAvailability: { preferredWeekdays: [1, 3] },
    preferredAccessibleInformationChannel: "Correo institucional",
  };
}
