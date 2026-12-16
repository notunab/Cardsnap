using System.ComponentModel.DataAnnotations.Schema;

namespace CardSnap.Api.Models;

public class Contact
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string? Company { get; set; }
    public string? Designation { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Website { get; set; }
    public string? Address { get; set; }
    public string? Notes { get; set; }
    public string? RawOcrText { get; set; }

    [Column("photo")]
    public string? Photo { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}