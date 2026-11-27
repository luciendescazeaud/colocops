// Réglages publics de l'application. Utilise des pseudos. Les clés restent sur le serveur.
export const COLOC = {
  name: "Coloc de démo",
  appName: "ColocOps",
  accent: "#7c3aed",
  members: ["Alex", "Camille", "Charlie", "Morgan", "Robin"],
  tasks: [
    { name: "Sols", role: "Responsable des sols", icon: "broom", steps: ["Passer le balai.", "Laver les sols des pièces communes."] },
    { name: "Poubelles", role: "Responsable du tri", icon: "trash", steps: ["Sortir les poubelles.", "Remettre des sacs propres."] },
    { name: "Cuisine", role: "Responsable de la cuisine", icon: "meal", steps: ["Nettoyer l’évier et le plan de travail.", "Ranger la vaisselle sèche."] },
    { name: "Salon", role: "Responsable du salon", icon: "sofa", steps: ["Dégager la table.", "Ranger les affaires communes."] },
    { name: "Courses", role: "Responsable des essentiels", icon: "cart", steps: ["Vérifier les essentiels.", "Organiser la prochaine activité."] }
  ],
  organizerTask: 4,
  bathrooms: {
    principale: { name: "Salle de bain principale", members: [0, 1, 2, 3, 4] }
  }
};
